/**
 * Interview mode. 'deep_dive' is the original resume-claim interview and the
 * default everywhere — unknown/missing values MUST fall back to it so legacy
 * sessions behave identically.
 */
export type InterviewMode = 'deep_dive' | 'ml_breadth' | 'behavioral' | 'mlsd';

export type InterviewLanguage = 'zh-CN' | 'en-US';

/**
 * Per-session configuration stored in interview_sessions.interview_config.
 * Every field is optional; a missing field means "exactly today's behavior"
 * (40min hard / 35min graceful, standard follow-up caps, zh-CN report).
 * Values are written by the browser and therefore untrusted — the server
 * clamps them at read time in resolveInterviewConfig().
 */
export interface InterviewConfig {
  /** Hard time limit in minutes. Server-clamped to [10, 40] (reaper-safe). */
  durationMin?: number;
  /** Follow-up pressure: lenient=1/1/2, standard=2/2/3 (today), strict=2/3/4. */
  strictness?: 'lenient' | 'standard' | 'strict';
  /** Pre-selects the candidate portal language via the invite link. */
  defaultLanguage?: InterviewLanguage;
  /** Language of the generated report. Default zh-CN (today's behavior). */
  reportLanguage?: InterviewLanguage;
}

export interface WorkExperience {
  company: string;
  title: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  bullets?: string[];
}

export interface CandidateInfo {
  name: string;
  email?: string;
  jobRole?: string;
  education: string[];
  workExperience: WorkExperience[];
  technicalSkills: string[];
}

export interface RankingSignals {
  relevanceToRole: number;
  technicalImportance: number;
  ambiguityRisk: number;
  businessImpact: number;
  interviewValue: number;
}

export interface Claim {
  id: string;
  topic: string;
  claim: string;
  experienceName?: string;
  sourceBullet?: string;
  claimType?: 'ownership' | 'implementation' | 'system_design' | 'experimentation' | 'impact' | 'deployment' | 'leadership' | 'domain_knowledge';
  mustVerify: string[];
  niceToHave?: string[];
  evidenceHints?: string[];
  rankingSignals: RankingSignals;
  rationale: string;
}

export interface ResumeAnalysis {
  candidateInfo: CandidateInfo;
  prioritizedClaims: Claim[];
  jobRoleContext: string;
}

export interface EvaluationScores {
  relevance: number;
  specificity: number;
  technicalDepth: number;
  ownership: number;
  evidence: number;
  clarity: number;
}

export interface TurnEvaluation {
  question: string;
  answer: string;
  turnType?: string;
  answerStatus?: string;
  notes: string;
}

/** Verbatim-quote justification tying one dimension score to the rubric. */
export interface ScoreJustification {
  dimension: string;
  quote: string;
  rationale: string;
}

export interface ClaimEvaluation {
  claimId?: string;
  claimText: string;
  experienceName?: string;
  verificationStatus: 'strong' | 'partial' | 'weak' | 'unverified';
  riskLevel: 'low' | 'medium' | 'high';
  missingPoints: string[];
  strengths: string[];
  weaknesses: string[];
  scores: EvaluationScores;
  turnEvaluations: TurnEvaluation[];
  /** Optional (rubric v2026-08-05+): quotes for the 2 lowest + 1 highest scored dimensions. */
  scoreJustifications?: ScoreJustification[];
  /** Optional (rubric v2026-08-05+): 0-1 evidence sufficiency for scoring this claim. */
  confidence?: number;
}

/** Audit stamp embedded in the report jsonb (rubric v2026-08-05+). */
export interface ReportMeta {
  rubricVersion?: string;
  promptVersion?: string;
  model?: string;
  mode?: InterviewMode;
  reportLanguage?: InterviewLanguage;
  weights?: Record<string, number>;
  scoreFormula?: string;
  generatedAt?: string;
}

export interface InterviewReport {
  overallRecommendation: string;
  overallScore: number;
  summary: string;
  strongestAreas: string[];
  riskFlags: string[];
  suggestedNextRoundFocus: string[];
  claimEvaluations: ClaimEvaluation[];
  /** Optional (rubric v2026-08-05+): what could NOT be determined this interview. */
  uncertainties?: string[];
  /** Optional (rubric v2026-08-05+): audit stamp for score reconstruction. */
  meta?: ReportMeta;
}

export interface StructuredInterviewTurn {
  requestId?: string;
  questionId?: string;
  timestamp?: string;
  question: string;
  answer: string;
  claimId?: string;
  claimText?: string;
  experienceName?: string;
  turnType?: "intro" | "main" | "follow_up" | "transition" | "closing" | "repeat" | "clarify";
  answerStatus?: 'answered' | 'partial' | 'clarification_request' | 'non_answer';
  decision?: 'FOLLOW_UP' | 'NEXT_CLAIM' | 'END_INTERVIEW' | 'REPEAT_QUESTION';
  coveredPoints?: string[];
  missingPoints?: string[];
}

export interface NextStep {
  decision: 'FOLLOW_UP' | 'NEXT_CLAIM' | 'END_INTERVIEW' | 'REPEAT_QUESTION';
  followUpIntent?: 'CLARIFY_GAP' | 'DEEPEN' | 'CHALLENGE' | 'COUNTERFACTUAL' | 'TRADEOFF' | 'OWNERSHIP' | 'EVIDENCE' | 'FAILURE';
  answerStatus: 'answered' | 'partial' | 'clarification_request' | 'non_answer';
  nextQuestion: string;
  spokenQuestion: string;
  decisionRationale: string;
  missingPoints: string[];
  coveredPoints: string[];
  lightweightScores: {
    relevance: number;
    specificity: number;
    technicalDepth: number;
    ownership: number;
    evidence: number;
  };
}

export * from './memory';
