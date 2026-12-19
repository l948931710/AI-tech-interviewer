import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * next-step.ts durability + idempotency tests (C1 fix).
 *
 * Covers the paths reachable WITHOUT mocking the Gemini stream:
 *  - the requestId guard (missing/blank → 400, so no NULL-request_id row is ever inserted)
 *  - the intro turn, which persists DURABLY (awaited) before responding, tolerates a 23505
 *    unique_violation as an idempotent retry, and returns an error (not the question) when
 *    persistence genuinely fails — so the client never advances past an unpersisted turn.
 */

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

let dbState: {
  sessions: Record<string, any>;
  transcripts: any[];
  claims: any[];
};

// Configurable result for the session_transcripts INSERT so we can simulate
// success, a genuine DB failure, and a 23505 unique_violation (idempotent retry).
let transcriptInsertResult: { error: any };

// Configurable result for interview_sessions UPDATEs (e.g. the intro → technical
// phase advance), which supabase reports as a result error rather than a throw.
let sessionUpdateResult: { error: any };

// Count the rate-limit RPC reports for the current window (<= limit ⇒ allowed).
let rateLimitCount: number;

// Records every .order() column per table so ordering contracts can be asserted
// (the position-first claims read is otherwise not test-locked anywhere).
let orderLog: { table: string; col: string }[];

// When > 0, the next claims read resolves with an undefined-column error and
// decrements — simulates the pre-migration window for the fallback re-query.
let claimsReadFailuresRemaining: number;

// Hoisted so the mock factory (which runs at import time, when the src/agent →
// supabase.ts module chain calls createClient) can reference it without a TDZ error.
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: {} as any }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockSupabase),
}));

vi.mock('../../api/api-auth', () => ({
  verifyAuth: vi.fn(),
}));

// Gemini must never be reached on these paths; if it is, fail loudly.
vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(() => {
    throw new Error('Gemini should not be called on the intro/guard paths');
  }),
}));

const ORIGINAL_ENV = process.env;

import handler from '../../api/agent/next-step';
import loadSession from '../../api/agent/load-session';
import { verifyAuth } from '../../api/api-auth';

const mockedVerifyAuth = vi.mocked(verifyAuth);

// ---------------------------------------------------------------------------
// DB mock — a chainable Supabase stub backed by dbState
// ---------------------------------------------------------------------------

function setupMockSupabase() {
  mockSupabase.from = vi.fn((table: string) => {
    const chain: any = { _table: table, _eqs: {} };

    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn((col: string, val: any) => {
      chain._eqs[col] = val;
      return chain;
    });
    chain.order = vi.fn((col: string) => {
      orderLog.push({ table, col });
      return chain;
    });
    chain.in = vi.fn(() => chain);

    chain.single = vi.fn(() => {
      if (table === 'interview_sessions') {
        const session = dbState.sessions[chain._eqs['id']];
        return Promise.resolve({ data: session || null, error: session ? null : { message: 'Not found' } });
      }
      // session_transcripts idempotency pre-check: no existing turn by default
      return Promise.resolve({ data: null, error: null });
    });

    // Array-returning reads (claims / transcripts) resolve via the thenable.
    chain.then = (resolve: any) => {
      if (table === 'session_transcripts') {
        return Promise.resolve({ data: dbState.transcripts, error: null }).then(resolve);
      }
      if (table === 'session_claims') {
        if (claimsReadFailuresRemaining > 0) {
          claimsReadFailuresRemaining--;
          return Promise.resolve({ data: null, error: { code: '42703', message: 'column session_claims.position does not exist' } }).then(resolve);
        }
        return Promise.resolve({ data: dbState.claims, error: null }).then(resolve);
      }
      return Promise.resolve({ data: [], error: null }).then(resolve);
    };

    chain.insert = vi.fn((rows: any) => {
      if (table === 'session_transcripts') {
        if (!transcriptInsertResult.error) {
          const toInsert = Array.isArray(rows) ? rows : [rows];
          dbState.transcripts.push(...toInsert);
        }
        return Promise.resolve(transcriptInsertResult);
      }
      return Promise.resolve({ data: null, error: null });
    });

    chain.update = vi.fn((updates: any) => {
      const updateChain: any = {};
      updateChain.eq = vi.fn((_col: string, val: any) => {
        if (table === 'interview_sessions' && sessionUpdateResult.error) {
          return Promise.resolve(sessionUpdateResult);
        }
        const session = dbState.sessions[val];
        if (session) Object.assign(session, updates);
        return Promise.resolve({ data: null, error: null });
      });
      return updateChain;
    });

    return chain;
  });

  // Rate-limit RPC (api/rate-limit.ts → underRateLimit → supabase.rpc('incr_rate_limit')).
  mockSupabase.rpc = vi.fn(() => Promise.resolve({ data: rateLimitCount, error: null }));
}

// ---------------------------------------------------------------------------
// Setup / Teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  process.env = {
    ...ORIGINAL_ENV,
    VITE_SUPABASE_URL: 'https://mock.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-key',
    VITE_SUPABASE_ANON_KEY: 'mock-anon-key',
    GEMINI_API_KEY: 'mock-gemini-key',
  };

  dbState = {
    sessions: {
      'sess-1': {
        id: 'sess-1',
        status: 'IN_PROGRESS',
        phase: 'intro',
        first_question: 'Tell me about the migration you led.',
        started_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        job_role_context: 'Backend role',
      },
    },
    transcripts: [],
    claims: [{
      id: 'c1', session_id: 'sess-1', topic: 'Migration',
      claim: 'Led the DB migration', experience_name: 'Acme',
      must_verify: ['rollback strategy'], ranking_signals: {},
    }],
  };
  transcriptInsertResult = { error: null };
  sessionUpdateResult = { error: null };
  rateLimitCount = 1;
  orderLog = [];
  claimsReadFailuresRemaining = 0;

  setupMockSupabase();

  mockedVerifyAuth.mockResolvedValue({ user: { id: 'candidate-sess-1' } });
});

afterEach(() => {
  process.env = ORIGINAL_ENV;
  vi.restoreAllMocks();
});

function makeRequest(body: any): Request {
  return new Request('https://test.com/api/agent/next-step', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Id': body.sessionId || 'sess-1',
      'X-Interview-Token': 'test-token',
    },
    body: JSON.stringify(body),
  });
}

const INTRO_BODY = {
  sessionId: 'sess-1',
  requestId: 'req-1',
  answer: 'Hi, I am a backend engineer.',
  question: 'Please introduce yourself.',
  questionId: 'q-intro',
  language: 'zh-CN',
};

// ===========================================================================
// 1. requestId guard — prevents un-dedupable NULL-request_id rows
// ===========================================================================
describe('next-step — requestId guard (C1)', () => {
  it('rejects a missing requestId with 400', async () => {
    const { requestId, ...noReqId } = INTRO_BODY;
    const res = await handler(makeRequest(noReqId), {});
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('requestId');
    // Nothing should have been persisted.
    expect(dbState.transcripts.length).toBe(0);
  });

  it('rejects a blank requestId with 400', async () => {
    const res = await handler(makeRequest({ ...INTRO_BODY, requestId: '' }), {});
    expect(res.status).toBe(400);
  });
});

// ===========================================================================
// 2. Intro turn — durable persistence before responding
// ===========================================================================
describe('next-step — intro turn durable persistence (C1)', () => {
  it('persists the turn + advances phase to technical, then returns the first question', async () => {
    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.nextQuestion).toBe('Tell me about the migration you led.');

    // Turn was durably written and phase advanced BEFORE the response.
    expect(dbState.transcripts.length).toBe(1);
    expect(dbState.transcripts[0].request_id).toBe('req-1');
    expect(dbState.sessions['sess-1'].phase).toBe('technical');
  });

  it('returns 503 (no advance) when the insert genuinely fails', async () => {
    transcriptInsertResult = { error: { code: '08006', message: 'connection failure' } };

    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(503);

    // The client must NOT be handed the next question, and phase must NOT advance,
    // so it retries the SAME requestId instead of silently losing the turn.
    const body = await res.json();
    expect(body.nextQuestion).toBeUndefined();
    expect(dbState.sessions['sess-1'].phase).toBe('intro');
  });

  it('treats a 23505 unique_violation as an idempotent success (200)', async () => {
    transcriptInsertResult = { error: { code: '23505', message: 'duplicate key' } };

    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.nextQuestion).toBe('Tell me about the migration you led.');
    // Idempotent: phase still advances even though the row already existed.
    expect(dbState.sessions['sess-1'].phase).toBe('technical');
  });

  it('returns 503 when the phase advance fails after the insert succeeded', async () => {
    sessionUpdateResult = { error: { code: '08006', message: 'connection failure' } };

    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(503);

    // Phase must remain 'intro' so the retried requestId re-runs the intro
    // handler: the transcript insert dedupes via 23505 and the update re-runs.
    // (Previously this error went unchecked and the session got stuck in
    // 'intro' while the client advanced — duplicating the first question.)
    const body = await res.json();
    expect(body.nextQuestion).toBeUndefined();
    expect(dbState.sessions['sess-1'].phase).toBe('intro');
  });
});

// ===========================================================================
// 3. Rate limiting (C4)
// ===========================================================================
describe('next-step — rate limiting (C4)', () => {
  it('returns 429 when the per-session rate limit is exceeded', async () => {
    rateLimitCount = 999; // over any configured limit

    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(429);
    // Nothing is persisted when throttled.
    expect(dbState.transcripts.length).toBe(0);
  });
});

// ===========================================================================
// 4. Per-session cost ceiling (C4)
// ===========================================================================
describe('next-step — cost ceiling (C4)', () => {
  it('gracefully ends the interview when the session is over budget', async () => {
    dbState.sessions['sess-1'].phase = 'technical';
    dbState.sessions['sess-1'].estimated_total_cost = 5; // over the $2 default ceiling

    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.decision).toBe('END_INTERVIEW');
    expect(body.decisionRationale).toBe('SERVER_COST_CEILING');
    expect(dbState.sessions['sess-1'].status).toBe('INTERVIEW_ENDED');
  });
});

// ===========================================================================
// 5. Non-answer fast-path — verifies next-step correctly wires the extracted,
//    unit-tested decision-engine logic (task #6 de-duplication).
// ===========================================================================
describe('next-step — non-answer fast-path wiring', () => {
  it('a first non-answer returns FOLLOW_UP without invoking the LLM', async () => {
    dbState.sessions['sess-1'].phase = 'technical';

    const res = await handler(makeRequest({ ...INTRO_BODY, answer: '不知道' }), {});
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.answerStatus).toBe('non_answer');
    expect(body.decision).toBe('FOLLOW_UP'); // first non-answer → CLARIFY, no Gemini call
  });

  it('the client auto-skip marker resolves deterministically without the LLM', async () => {
    dbState.sessions['sess-1'].phase = 'technical';

    // The Gemini mock throws if constructed, so a 200 here proves no LLM call.
    const res = await handler(
      makeRequest({ ...INTRO_BODY, answer: '（候选人长时间未作答，跳过此问题）' }),
      {}
    );
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.answerStatus).toBe('non_answer');
    expect(body.decision).toBe('FOLLOW_UP'); // first skip → gentle retry, same ladder as spoken non-answers
  });
});

// ===========================================================================
// 7. Claims ordering contract — position-first with legacy fallback
// ===========================================================================
describe('next-step — claims ordering (position-first + pre-migration fallback)', () => {
  it('reads claims ordered by position, then experience_name, then id', async () => {
    const res = await handler(makeRequest(INTRO_BODY), {});
    expect(res.status).toBe(200);

    const claimOrders = orderLog.filter(o => o.table === 'session_claims').map(o => o.col);
    expect(claimOrders).toEqual(['position', 'experience_name', 'id']);
  });

  it('falls back to the legacy ORDER BY when the position column is missing', async () => {
    claimsReadFailuresRemaining = 1; // first (position-ordered) claims read errors
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await handler(makeRequest(INTRO_BODY), {});
    warn.mockRestore();
    expect(res.status).toBe(200); // the turn still succeeds

    const claimOrders = orderLog.filter(o => o.table === 'session_claims').map(o => o.col);
    expect(claimOrders).toEqual(['position', 'experience_name', 'id', 'experience_name', 'id']);
  });
});

// ===========================================================================
// 8. interview_config — duration reaches the hard-timeout guard
// ===========================================================================
describe('next-step — configured duration drives the server hard timeout', () => {
  function technicalSessionStartedMinutesAgo(minutes: number, interviewConfig?: any) {
    const startedAt = new Date(Date.now() - minutes * 60 * 1000).toISOString();
    dbState.sessions['sess-1'] = {
      ...dbState.sessions['sess-1'],
      phase: 'technical',
      started_at: startedAt,
      created_at: startedAt,
      ...(interviewConfig !== undefined ? { interview_config: interviewConfig } : {}),
    };
  }

  const TECH_BODY = { ...INTRO_BODY, requestId: 'req-tech-1', answer: '不知道', question: 'Q1?', questionId: 'q-1' };

  it('a 20-minute session is over at 25 minutes elapsed', async () => {
    technicalSessionStartedMinutesAgo(25, { durationMin: 20 });
    const res = await handler(makeRequest(TECH_BODY), {});
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision).toBe('END_INTERVIEW');
    expect(body.decisionRationale).toBe('SERVER_HARD_TIMEOUT');
  });

  it('a default (legacy, no config) session is NOT over at 25 minutes elapsed', async () => {
    technicalSessionStartedMinutesAgo(25);
    const res = await handler(makeRequest(TECH_BODY), {});
    expect(res.status).toBe(200);
    const body = await res.json();
    // Fast-path non-answer turn, not a timeout — proves the 40-minute default held.
    expect(body.decisionRationale).not.toBe('SERVER_HARD_TIMEOUT');
    expect(body.answerStatus).toBe('non_answer');
  });
});

describe('recovery across partial commits', () => {
  it('returns the pending question, original start and a closed state on reconnect', async () => {
    await handler(makeRequest(INTRO_BODY), {});
    const restored = await (await loadSession(makeRequest(INTRO_BODY))).json();
    expect(restored.pendingQuestion).toBe(dbState.sessions['sess-1'].first_question);
    expect(restored.pendingQuestion).not.toBe(INTRO_BODY.question);
    expect(restored.startedAt).toBe(Date.parse(dbState.sessions['sess-1'].started_at));
    dbState.transcripts.push({ decision: 'END_INTERVIEW', next_question: 'Thanks.' });
    const ended = await (await loadSession(makeRequest(INTRO_BODY))).json();
    expect(ended.pendingQuestion).toBeNull();
  });

  it('repairs an intro phase update on replay before accepting a new answer', async () => {
    sessionUpdateResult = { error: { message: 'Interrupted' } };
    expect((await handler(makeRequest(INTRO_BODY), {})).status).toBe(503);
    expect((await handler(makeRequest(INTRO_BODY), {})).status).toBe(503);
    sessionUpdateResult = { error: null };
    const replay = await handler(makeRequest(INTRO_BODY), {});
    expect((await replay.json()).nextQuestion).toBe(dbState.sessions['sess-1'].first_question);
    expect(dbState.sessions['sess-1'].phase).toBe('technical');
    expect(dbState.transcripts).toHaveLength(1);
    const answer = await handler(makeRequest({ ...INTRO_BODY, requestId: 'r2', answer: 'Pass' }), {});
    expect((await answer.json()).decision).toBe('FOLLOW_UP');
  });

  it('replays a committed turn before the budget guard and repairs a failed closing update', async () => {
    const session = dbState.sessions['sess-1'];
    session.phase = 'technical';
    const body = { ...INTRO_BODY, answer: 'Pass' };
    const first = await handler(makeRequest(body), {});
    session.estimated_total_cost = 5;
    const replay = await handler(makeRequest(body), {});
    expect((await replay.json()).nextQuestion).toBe((await first.json()).nextQuestion);
    expect(session.status).toBe('IN_PROGRESS');
    sessionUpdateResult = { error: { message: 'Interrupted' } };
    const last = { ...body, requestId: 'r2' };
    expect((await handler(makeRequest(last), {})).status).toBe(503);
    sessionUpdateResult = { error: null };
    expect((await (await handler(makeRequest(last), {})).json()).decision).toBe('END_INTERVIEW');
    expect(session.status).toBe('INTERVIEW_ENDED');
    expect(dbState.transcripts).toHaveLength(2);
  });

  it('does not reset the interview when claims cannot be restored', async () => {
    claimsReadFailuresRemaining = 2;
    expect((await handler(makeRequest(INTRO_BODY), {})).status).toBe(503);
    expect(dbState.transcripts).toHaveLength(0);
  });
});
