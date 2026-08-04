import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { verifyAuth } from "../api-auth";
import { logLLMUsage, extractUsageMetadata } from "../llm-logger";
import { resolveInterviewConfig, modeIntroText, modeFirstQuestionInstruction, selectClaimsOrdered, ENGINE_PROMPT_VERSION } from "./mode-config";

export const config = { runtime: 'edge' };

let cachedAI: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not configured.");
  if (!cachedAI) cachedAI = new GoogleGenAI({ apiKey });
  return cachedAI;
}

// S9 fix: Module-level cache (persists across warm invocations on Edge)
let cachedAdmin: any = null;
function getSupabaseAdmin() {
  if (!cachedAdmin) {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseServiceKey) throw new Error("Missing Supabase config.");
    cachedAdmin = createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false } });
  }
  return cachedAdmin;
}

export default async function handler(req: Request) {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  const auth = await verifyAuth(req);
  if (auth.error) return auth.error;

  try {
    const { sessionId, language = 'zh-CN' } = await req.json();

    if (sessionId !== auth.user.id.replace('candidate-', '')) {
      return new Response(JSON.stringify({ error: "Context mismatch" }), { status: 403 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: sessionData, error: sessionError } = await supabaseAdmin
      .from('interview_sessions')
      .select('*')
      .eq('id', sessionId)
      .single();

    if (sessionError || !sessionData) {
      return new Response(JSON.stringify({ error: "Session not found" }), { status: 404 });
    }

    const { data: claimsData } = await selectClaimsOrdered(supabaseAdmin, sessionId);
    if (!claimsData || claimsData.length === 0) {
      return new Response(JSON.stringify({ error: "No claims in session" }), { status: 400 });
    }

    // Mode & config resolution — legacy rows resolve to deep_dive with the
    // original prompts/intro byte-for-byte.
    const modeCfg = resolveInterviewConfig(sessionData);

    const firstClaim = claimsData[0];
    const candidateInfo = sessionData.candidate_info;
    const jdText = sessionData.jd_text;

    // SECURE PROMPT CONSTRUCTION — System instructions are structurally separated
    // from candidate-sourced data to prevent prompt injection from resume content.
    const systemInstruction = modeFirstQuestionInstruction(modeCfg.mode, language);

    // User message contains ONLY candidate-sourced data (untrusted)
    const userData = `Candidate Info: ${JSON.stringify(candidateInfo)}

Job Description: ${JSON.stringify(jdText)}

High-priority claim to probe:
Topic: ${JSON.stringify(firstClaim.topic)}
Claim: ${JSON.stringify(firstClaim.claim)}
Experience/Project Name: ${JSON.stringify(firstClaim.experience_name || 'Not specified')}
Must Verify Points: ${JSON.stringify(firstClaim.must_verify || [])}
Nice-to-Have Points: ${JSON.stringify(firstClaim.nice_to_have || [])}
Evidence Hints: ${JSON.stringify(firstClaim.evidence_hints || [])}
Rationale for probing: ${JSON.stringify(firstClaim.rationale)}`;

    // ATOMIC START CLAIM: set started_at as a single-winner idempotency token
    // BEFORE the expensive LLM call, so a double-click / retry cannot double-bill.
    const { data: startClaim } = await supabaseAdmin
      .from('interview_sessions')
      .update({ started_at: new Date().toISOString() })
      .eq('id', sessionId)
      .is('started_at', null)
      .select('id')
      .single();
    if (!startClaim) {
      // Duplicate/replay start: another request already claimed this session.
      // Return the intro WITHOUT calling the LLM again (idempotent, no double-bill).
      const introText = modeIntroText(modeCfg.mode, language);
      return new Response(JSON.stringify({
        nextQuestion: introText, spokenQuestion: introText,
        decision: "NEXT_CLAIM", answerStatus: "answered",
        decisionRationale: "[System] Interview already started; returning intro (idempotent replay)."
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    const ai = getAI();
    const llmStartTime = Date.now();
    let streamResponse: any;

    try {
      streamResponse = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: userData,
        config: {
          systemInstruction: systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              question: { type: "STRING" },
              spokenQuestion: { type: "STRING" },
              rationale: { type: "STRING" }
            },
            required: ["question", "spokenQuestion", "rationale"]
          }
        }
      });
    } catch (llmError: any) {
      // Log the failed call before re-throwing
      logLLMUsage(supabaseAdmin, {
        sessionId, endpoint: 'start', model: 'gemini-3.5-flash', promptVersion: ENGINE_PROMPT_VERSION,
        billingMode: 'text', latencyMs: Date.now() - llmStartTime,
        success: false, errorCode: llmError.message || 'LLM_ERROR'
      });
      // Reset the start claim so a genuine retry can proceed (don't poison the session on LLM failure).
      await supabaseAdmin.from('interview_sessions').update({ started_at: null }).eq('id', sessionId);
      throw llmError;
    }
    const llmLatencyMs = Date.now() - llmStartTime;
    const usageMeta = extractUsageMetadata(streamResponse);

    // Fire-and-forget: log LLM usage (trigger auto-increments session counters)
    logLLMUsage(supabaseAdmin, {
      sessionId, endpoint: 'start', model: 'gemini-3.5-flash', promptVersion: ENGINE_PROMPT_VERSION,
      billingMode: 'text', latencyMs: llmLatencyMs, success: true,
      ...usageMeta
    });

    let rawText = streamResponse.text || "{}";
    rawText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(rawText);

    // Save the pre-computed first question to DB, and transition the session cleanly.
    const updates: any = { 
      status: 'IN_PROGRESS', 
      phase: 'intro', 
      first_question: parsed.question 
    };

    const { error: updateError } = await supabaseAdmin
      .from('interview_sessions')
      .update(updates)
      .eq('id', sessionId);

    if (updateError) {
      console.error("[Start] DB Update error:", updateError);
      return new Response(JSON.stringify({ error: updateError.message }), { status: 500 });
    }

    // M1 fix: Atomic token claim — check + increment in a single SQL statement.
    // S10 fix: Reuse tokenHash from verifyAuth() instead of rehashing.
    if (auth.tokenHash && process.env.VITE_USE_LOCAL_DB !== 'true') {
      const { data: claimResult, error: claimError } = await supabaseAdmin
        .rpc('claim_invite_token', {
          p_token_hash: auth.tokenHash,
          p_session_id: sessionId
        });

      if (claimError) {
        console.error('[Start] Token claim RPC error:', claimError);
      } else if (!claimResult || claimResult.length === 0) {
        console.warn(`[Start] Token claim returned empty — token may be exhausted for session ${sessionId}`);
      }
    }

    const introText = modeIntroText(modeCfg.mode, language);

    // We return the intro question to kick off the candidate's turn
    return new Response(JSON.stringify({
      nextQuestion: introText,
      spokenQuestion: introText,
      decision: "NEXT_CLAIM",
      answerStatus: "answered",
      decisionRationale: "[System] Started interview, returning intro question."
    }), { status: 200, headers: { "Content-Type": "application/json" } });

  } catch (error: any) {
    console.error("[Start] Fatal error:", error);
    return new Response(JSON.stringify({ error: error.message || "Internal Server Error" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
}
