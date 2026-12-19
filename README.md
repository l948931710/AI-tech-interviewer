# AI Tech Interviewer

AURA supports personal mock interviews and invite-based technical interviews. Personal practice gives the person answering direct feedback. The recruiter portal keeps its own interview plans, invite links, transcripts and evaluations.

## Practice on your computer

Use Node.js 22 and run the following from the project root.

```bash
npm ci
npm run practice
```

Open [the practice room](http://127.0.0.1:3002/practice) or use the address Vite prints if that port is busy. No Supabase project, recruiter account, camera or API key is required for local practice.

- **Start in English.** The default FDE screen includes English coaching. Choose **AI engineering · Agent systems** for technical practice. Both have a core set and six additional customer or production scenarios. Quick rounds cover three topics and full rounds cover six. There are also tracks for projects, behavior, ML fundamentals and ML system design.
- **Bring your own résumé and JD.** Upload or paste the two documents separately. Preview the shared topic and check the extracted text. FDE, AI engineering and project rounds can draw on shared skills. **My questions** follows up to 12 lines in order, with no extra probes.
- **Rehearse your introduction.** Core FDE and AI engineering interviews start with “Tell me a little about yourself” or a related question. **Opening question** lets you preview the question, choose a recognized job responsibility or skill, or jump straight to the project or agent design question. **Plan your introduction** shows a fill-in outline. The 60–90 seconds are a suggestion. The introduction counts as one of the three or six topics. Scenario sets, the linked case and custom questions keep their original order.
- **Stay with one customer.** In either engineering track, select **Question set → One customer case · Parts desk**. Decisions about confirming a part and handing off an uncertain order can shape later questions. Other sets still cover independent topics.
- **Choose how to answer.** By default, type or tap **Speak**, then **Stop mic** and edit. Submit with the button or Cmd/Ctrl + Enter. Silence never submits in manual mode. You can ask for a clarification, a hint, more time, a slower replay or permission to anonymize a story without spending an attempt.
- **Practice hands-free.** When voice input is available, **Set up a hands-free mock** selects end-of-session feedback and aloud playback. **Start interview** opens the microphone, including during playback. Headphones help with echo. Say “That’s my answer” or “回答完毕” to submit, “That’s my question” to ask and “No more questions” to finish. Direct help requests are handled automatically. The optional six-second mode also sends eligible finalized text after quiet. Speech recognition can be wrong. Use manual mode if you want to review every submission.
- **Review and repeat.** Choose feedback after each answer or at the end. Ask up to three ungraded questions in a fictional wrap-up. **English to rehearse** groups recurring edits and links to the original questions. Retry up to five total attempts per question. A corrected attempt retires that edit for the question. **Save notes** exports a text file. Verify suggestions against your own words.

In an English round, use **Clarify question → 中文提示** for a one-time Chinese hint. The original question and browser dictation language stay in English. In hands-free mode, a request to stop or an ambiguous submission command can leave the draft for manual review. With Local AI and **At the end**, the next topic can open while feedback on the preceding follow-up finishes. The main question still waits for the interviewer's decision to follow up. The review labels built-in guidance when it replaces a model observation or next step.

### Optional on-device dictation

Run `npm run practice:voice` once and restart `npm run practice`. This installs [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and a checksum-verified [X-ASR](https://github.com/Gilgamesh-J/X-ASR) English and Chinese streaming model under `scripts/practice-speech/`. The download includes a 128 MiB model archive. Setup needs Node 22, a supported native package and `tar` with bzip2 support. The regular build works without this step.

In a question, select **Enable hands-free · 6-second pause** or **Enable hands-free · voice command**. Allow microphone access if prompted. Browser recognition runs first when available. On a browser recognition network error, the app switches to the local decoder and keeps using it for subsequent turns until reload. Wait for **On-device dictation** before speaking. An interrupted partial answer stays editable and needs explicit reactivation. Switching tabs or reloading also requires reactivation.

During on-device dictation, microphone audio goes to the loopback practice server, which transcribes it in memory. This step needs no API key. Browser speech services, interviewer playback and feedback have separate network behavior. Submitted text still follows your interviewer selection.

### Interviewer options

| Interviewer | Availability and data flow |
| --- | --- |
| Local AI | With Ollama running on this computer and `llama3.2:latest` installed, the local server selects it by default. To use another installed model, set `PRACTICE_OLLAMA_MODEL` to its exact local tag in `.env.local` and restart. The app never downloads models or switches your answers to the cloud automatically. |
| Built-in practice guide | Available without a model or key. Includes self-review prompts, targeted FDE exercises and English phrase checks. |
| Gemini 3.6 Flash | Select `gemini-3.6-flash` for text feedback and follow-ups. The browser handles playback. |
| Gemini 4 Live | Select `gemini-4-live` for coaching through the [Gemini Live API](https://ai.google.dev/gemini-api/docs/live-api/tools). Enable **Read questions aloud** for Gemini voice or use **Read aloud** as needed. Dictation uses browser recognition or the local fallback. |

Both Gemini options send submitted answers and practice context to Google. Set `GEMINI_API_KEY` on the server and restart. Hosted practice also requires a signed-in Supabase account and the rate-limit migration. Candidate invite tokens cannot use it. API charges may apply. Each Live playback cache miss and each submitted answer that needs feedback opens a separate connection. Playback sends only the line to read. A completed reading of the current question can be replayed from memory at normal or slower speed. If the Live transcript appears to differ, follow the on-screen question. That reading is excluded from the cache.

If feedback fails, the draft stays editable. Retry explicitly or use the guide once or for the rest of the round. When available, **Continue with Local AI** moves the rest of the interview to Ollama and browser playback. **Retry with Flash** keeps Live voice while changing feedback to Flash until you switch back. No automatic cloud retry runs after a failure or refresh.

The browser reads text from searchable PDF, DOCX, UTF-8 TXT and Markdown files. Each file can contain up to 60,000 characters and be up to 10 MB, with a 50-page limit for PDFs. Scans need a text layer. Use **Review & edit** to check formatting and remove personal details before starting. Only extracted text is used. Each AI request shares 10,000 characters across the résumé, job description and extra notes. Longer inputs contribute excerpts from their beginning and end. A local model may receive shorter excerpts so that the current answer fits.

The app keeps the current session, extracted text, notes and draft in this tab’s `sessionStorage` for refresh recovery. **Clear session** removes the tab copy. **New interview** clears the answers but carries the settings and materials to setup. Exported files remain on your device. **Save practice focus** optionally keeps only a random round ID and focus categories for up to eight rounds in this browser. Use **Forget history** in setup to remove them.

Practice does not write to HR tables or save microphone recordings. Your browser may use external speech services for dictation and playback. Choose typed answers with playback off to avoid those services. Switching tabs stops dictation and pauses the question timer. Reloading never starts the microphone or replays audio automatically.

Keep the dedicated practice server on loopback. The ordinary hosted route is `/practice`. The invite and recruiter flow below has its own server-backed state machine. See the [practice walkthrough and UX findings](docs/PRACTICE_UX.md), [end-to-end tests](docs/PRACTICE_E2E.md) and [engineering review](docs/PRACTICE_REVIEW.md) for evidence and limits.

## 🌟 Key Features

- **Automated Resume Parsing & Profiling:** Extracts verifiable technical claims from a resume and prioritizes them based on JD relevance and business impact.
- **Four Interview Modes:** The claim state machine generalizes beyond resume deep-dives — `ml_breadth` (ML-theory phone screen quizzed topic by topic), `behavioral` (STAR probing over a story bank), and `mlsd` (verbal ML system design walked through six fixed stages: requirements → metrics → data → model → serving → monitoring), each with mode-specific prompts, transition phrasing, and report rubric. Per-session `interview_config` tunes duration (10–40 min, reaper-safe), follow-up strictness (lenient/standard/strict), and interview/report language; defaults reproduce the original deep-dive behavior byte-for-byte, so legacy sessions replay identically.
- **Stateful Interview Engine:** Tracks the state of each "Claim" (verified, unverified, missing points) logically, not just conversationally.
- **Adaptive Follow-Up Planning:** Analyzes candidate answers in real time to clarify gaps, challenge superficial answers, deepen technical scope, or advance to the next topic — with per-claim depth floors and caps so strong candidates move faster and weak answers get bounded probing.
- **Voice-Native Architecture:** Optimized for low-latency TTS via sentence-level SSE streaming, so audio playback begins while the LLM is still generating. Bilingual (中文 / English) with barge-in interruption, staged silence escalation, a typed-answer fallback, and seamless reconnection.
- **Comprehensive Evaluation Reports:** Evaluates candidates on multiple dimensions (technical depth, evidence, relevance, specificity) with complete Q&A traceability.
- **Deterministic Guardrails:** The LLM is prompted with the exact state-machine constraints each turn, and a unit-tested override ladder enforces them as a backstop — the interview can never hang, loop, or overrun its limits.
- **Idempotent Turn Processing:** Each interview turn carries a unique `requestId` and is persisted durably before the client advances, enabling safe retries without duplicate transcript entries or state corruption.
- **Rate Limiting & Cost Ceilings:** Per-session fixed-window rate limits (Postgres-backed, no Redis) plus a hard per-session spend ceiling stop scripted floods and runaway billing.
- **Invite-Token Authentication:** Candidates authenticate via SHA-256 hashed single-use tokens with expiration, usage limits, IP audit logging, and reconnection support.
- **LLM Cost Observability:** Every Gemini API call (text and TTS) is logged with token counts, latency, and estimated cost to a centralized `llm_usage_logs` table.
- **Prompt Injection Hardening:** System instructions and candidate-sourced data are structurally separated, with candidate answers wrapped in explicit `<candidate_answer>` tags to prevent prompt override attacks.

## 🧠 System Architecture

```mermaid
flowchart TD
    subgraph Input Phase
        Resume[Candidate Resume]
        JD[Job Description]
    end

    subgraph Agent Core Pipeline
        Parser[Resume Parser & Claim Prioritizer]
        Memory[(Long-term Memory & State Tracker)]
        InitQ[First-Question Generator]
        Engine["Turn Decision Loop<br/>(LLM + deterministic overrides)"]
        ReportGen[Report Generator]
    end

    subgraph User Interaction
        FrontEnd[Web / Audio Interface]
        Candidate[Candidate]
    end

    Resume --> Parser
    JD --> Parser
    Parser -->|"Prioritized Claims\n& Job Context"| Memory

    Memory -.->|"Curates specific\nClaim Context"| InitQ
    InitQ -->|"Generates 1st Question"| FrontEnd
    FrontEnd <-->|"Audio I/O"| Candidate
    
    Candidate -->|"Speech-to-Text Answer"| Engine
    Memory <-->|"Fetches State"| Engine
    
    Engine -->|"Decision: Follow Up, Repeat,\nNext Claim, or End"| FrontEnd
    Engine -->|"Updates Answer Status\n& Missing Points"| Memory
    
    Memory -->|"Complete Q&A Transcript\n& Claim Status"| ReportGen
    ReportGen -->|"Final Interview Report"| Result[Comprehensive Evaluation Report]
```

## 🪜 Interview Flow

The interview is a server-driven state machine. Every turn re-derives the full state from the persisted transcript (stateless edge functions), decides, persists, then responds.

1. **System check & start** — the candidate verifies camera/mic/ASR/network, then the intro question plays while the first technical question is pre-computed from the first claim in the interview plan.
2. **Intro phase** — one self-introduction turn, then an atomic phase advance to `technical`.
3. **Technical phase** — the engine walks the prioritized claim set (grouped by experience). For each claim:
   - **Depth floor & caps:** at least 2 questions per claim; up to 2 follow-ups, plus 1 extra only if must-verify points are still missing (hard cap 3).
   - **Per-turn decisions:** `FOLLOW_UP`, `NEXT_CLAIM`, `REPEAT_QUESTION`, or `END_INTERVIEW`. The prompt receives the exact allowed decisions for the current state (rendered by `buildDecisionRules()` from the same values the override ladder enforces), so the model can advance adaptively once must-verify points are covered instead of always probing to the cap.
   - **Clarifications:** a question is repeated at most once — guarded both by `questionId` counting and a transcript-derived repeat streak, so "could you repeat that?" can never loop.
   - **Non-answers:** "不知道" / "I don't know"-style answers (including trailing ASR punctuation) resolve via a deterministic fast path with no LLM call: first one gets a gentler re-approach, a second consecutive one skips the claim, and two consecutive failed claims end the interview. The client's silence auto-skip marker takes the same path.
4. **Time budget** — graceful wind-down begins at 35 minutes (claims are force-advanced); a hard cutoff ends the interview at 40 minutes. A per-session cost ceiling ends it the same graceful way.
5. **Wrap-up & report** — the closing turn marks the session `INTERVIEW_ENDED`, and the evaluation report is generated from the structured transcript.

Because spoken sentences stream out before the deterministic override ladder runs, any turn whose question gets rewritten by an override also emits a corrective sentence event — the audio the candidate hears always ends on the same question that is displayed, persisted, and replayed into memory.

## 🧩 Core Components

### Live turn loop (`api/agent/` — Vercel Edge)
- **`start.ts`** — Atomically claims the session start (double-click/retry safe), generates the first technical question from the top claim with `gemini-3.5-flash`, and returns the intro.
- **`next-step.ts`** — The per-turn orchestrator: restores `InterviewMemory` from the transcript, runs the non-answer fast path, streams the LLM's spoken question sentence-by-sentence over SSE, applies the override ladder, and durably persists the turn before emitting the atomic `complete` event.
- **`decision-engine.ts`** — Pure, unit-tested decision logic with zero side effects: non-answer/skip-marker detection, the post-LLM override ladder (repeat-once, min-question floor, follow-up caps, forced advancement, covered-point sanitization), and `buildDecisionRules()`, the prompt-facing mirror of those same rules.

### Shared agent core (`src/agent/`)
- **`memory.ts`** — The "brain": explicitly models interview state instead of dumping raw chat history into context. Tracks global metrics (consecutive non-answers, consecutive failed claims) and per-claim variables (must-verify points, covered points, follow-up and repeat counts). Fully reconstructable from the transcript for stateless execution and session reconnection.
- **`resumeParser.ts` / `claimPrioritizer.ts`** — Extract the most impactful verifiable claims from resume + JD (via the authenticated `/api/generate` proxy on `gemini-3.5-flash`), each broken into "Must Verify" points and "Evidence Hints".
- **`reportGenerator.ts`** — Post-interview evaluation on `gemini-3.1-pro-preview`: maps answers back to the original claims and scores Technical Depth, Clarity, and Ownership into a documented Hire / No-Hire recommendation.

### Local & simulation mode (`src/agent/core.ts`, `followUpPlanner.ts`, `questionGenerator.ts`, `src/testing/`)
A browser-side agent loop (enabled with `VITE_USE_LOCAL_DB=true`) plus a simulation harness (`scripts/runBatchSimulation.ts`, fake candidates, LLM judge) for developing and benchmarking interviewing behavior without live sessions.

---

## 🔧 Production Infrastructure

### Streaming Pipeline (SSE)
The `next-step` API returns an SSE (`text/event-stream`) response that streams `sentence` events as the LLM generates each sentence of the spoken question. The client starts TTS synthesis per sentence immediately — achieving ~1-2s time-to-first-audio versus a 3-5s wait-for-full-response model. If the override ladder rewrites the question after sentences were already streamed, a corrective sentence event keeps audio and transcript consistent. Falls back to standard JSON for fast-path responses (non-answer detection, idempotent replays).

### Durable, Idempotent Turn Persistence
Each turn carries a unique `requestId` (rejected if missing — it is the sole idempotency key). Replayed requests return the cached turn without re-invoking the LLM. Every turn — including the intro's phase advance — is awaited to durable storage *before* the client is told to advance: a unique-violation (23505) counts as an idempotent retry, and any real persistence failure returns an error/`error` event so the client retries the **same** `requestId` instead of silently losing the turn.

### Rate Limiting & Cost Ceilings (`rate-limit.ts`)
Fixed-window per-session limits backed by Postgres (`incr_rate_limit` RPC — no Redis): 20/min interview turns, 45/min TTS calls, 30/min generate-proxy calls, 10/min report generations. The limiter fails open; the hard backstop is a per-session spend ceiling (default $2, ~4× a normal interview) plus a 250-call cap, enforced from denormalized counters and ended as gracefully as a timeout.

### Non-Answer Fast Path
Obvious non-answers ("不知道", "pass", "I don't know" — trailing ASR punctuation tolerated) and the client's machine-generated silence-skip markers are detected via regex before reaching the LLM, saving ~1s latency and one Gemini call per skipped turn while keeping skip behavior deterministic.

### Session Reaper (Cron)
A Vercel Cron job (`/api/admin/reaper`) runs every 15 minutes to mark stale `IN_PROGRESS` sessions (>45 min) as `NOT_FINISHED`, preventing orphaned sessions from blocking report generation.

### LLM Usage Logger (`llm-logger.ts`)
A centralized, fire-and-forget logger that:
- Estimates cost from a maintained per-model pricing table (USD per 1M tokens)
- Logs every LLM call (start, next-step, generate-report, tts-stream) with token counts, latency, and cost to `llm_usage_logs`
- Postgres triggers auto-increment session-level aggregate counters (which also feed the cost ceiling)

### Invite Token Auth (`api-auth.ts`)
Dual-path authentication supporting Supabase JWT (HR dashboard) and SHA-256 hashed invite tokens (candidates). Token validation includes expiration checks, revocation status, usage limits, session age enforcement (24h max), and IP-based reconnection verification with async audit logging. Every candidate endpoint additionally verifies the session context matches the authenticated identity.

### Report Generation Hardening (`generate-report.ts`)
- **Atomic GENERATING lock** prevents race conditions from concurrent report requests
- **45s LLM execution timeout** with watchdog timer for stream stalls
- **Structured rollback** on failure: restores session to `INTERVIEW_ENDED` with failure metadata (`retry_count`, `failure_reason`, `error_type`)
- **JSON repair** via `jsonrepair` for partial LLM outputs
- **Post-processing**: zero-out scores for claims where all turns were non-answers
- **Structured logging** with request tracing (`request_id`, `user_id`, `latency_ms`)

---

## 🧪 Test Suite

A multi-layered **Vitest** framework, run on every push/PR by GitHub Actions (type-check → unit + integration tests → build).

### Unit Tests (`tests/unit/`)
- **`memory.test.ts`** — InterviewMemory state machine: transcript restoration, claim advancement, counter and repeat-streak tracking
- **`decision-engine.test.ts`** — Non-answer/skip-marker detection, the full override ladder and its precedence, and the prompt-rule rendering that mirrors it
- **`next-step-persistence.test.ts`** — Durability contract: requestId guard, persist-before-respond, idempotent 23505 handling, phase-advance failures, rate limiting, cost ceiling, fast-path wiring
- **`behavioral-metrics.test.ts`** — Behavioral metrics: follow-up depth, recovery rates, consecutive failure handling
- **`auth.test.ts`** — Token validation, expiration, revocation, IP matching
- **`rate-limit.test.ts`** — Fixed-window limiter and fail-open behavior
- **`status-transitions.test.ts`** — Session lifecycle state transitions
- **`llm-output-safety.test.ts`** — LLM output sanitization and prompt injection defense

### Eval Tests (`tests/eval/` — requires `GEMINI_API_KEY`, excluded from CI)
- **`eval-metrics.test.ts`** — Golden-set regression for LLM judgment calibration
- **`eval-next-step.test.ts`** — Turn-decision quality evaluation against golden answers
- **`eval-report.test.ts`** — Report generation scoring consistency

### Integration Tests (`tests/integration/`)
- **`interview-flow.test.ts`** — End-to-end interview flow with multi-claim state transitions, backed by shared fixtures (`tests/fixtures/`) and mocks (`tests/helpers/`)

---

## 🚀 Run the recruiter and invite flow locally

**Prerequisites:** Node.js 22 recommended

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Environment Setup:**
   Create a `.env.local` file in the root directory and set your API keys:
   ```env
   GEMINI_API_KEY="your_google_gemini_api_key"
   VITE_SUPABASE_URL="your_supabase_url"
   VITE_SUPABASE_ANON_KEY="your_supabase_key"
   SUPABASE_SERVICE_ROLE_KEY="your_service_role_key"
   ```
   Optional knobs: `MAX_SESSION_COST_USD` (default 2), `MAX_SESSION_LLM_CALLS` (default 250), `VITE_USE_LOCAL_DB=true` for the browser-only local mode.

3. **Database migrations:**
   Apply the SQL in `supabase/migrations/` to your Supabase project (rate limiting + transcript idempotency + interview modes). Note the deploy gate: `20260804000003_interview_modes.sql` must be applied **before** deploying code that creates non-deep-dive sessions — the read path falls back to the legacy ordering pre-migration, but new-mode session creation requires the columns.

4. **Run the development server:**
   ```bash
   npm run dev
   ```

5. **Run tests:**
   ```bash
   npm run test:ci                                  # unit + integration (what CI runs)
   GEMINI_API_KEY=xxx npx vitest run tests/eval     # live-LLM eval suite
   ```

6. **Access the App:**
   Open your browser and navigate to the local URL (usually `http://localhost:3000`).

---
*Built with React, Vite, Supabase, and powered by Gemini 3.5 Flash (interview turns) & Gemini 3.1 Pro (evaluation reports) via the Google GenAI SDK. Deployed on Vercel Edge Runtime.*
