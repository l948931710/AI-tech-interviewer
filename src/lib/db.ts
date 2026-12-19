import { CandidateInfo, Claim, InterviewConfig, InterviewMode, InterviewReport, StructuredInterviewTurn } from '../agent';
import { dbLocal } from './db_local';
import { dbSupabase } from './db_supabase';

export type InterviewStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'NOT_FINISHED' | 'INTERVIEW_ENDED' | 'GENERATING';

export interface InterviewSession {
  id: string;
  createdAt: number;
  startedAt?: number | null;
  pendingQuestion?: string | null;
  status: InterviewStatus;
  
  // Data from Setup (HR)
  jdText: string;
  jobRoleContext: string;
  candidateInfo: CandidateInfo;
  claims: Claim[];

  // Interview mode + per-session config. Optional for backward compatibility:
  // legacy sessions (and rows created before the 20260804000003 migration)
  // behave as mode='deep_dive' with an empty config.
  mode?: InterviewMode;
  interviewConfig?: InterviewConfig;
  /** Resolved (clamped) hard limit in minutes — set by load-session for portal display. */
  durationMin?: number;
  
  // Data accumulated during Candidate Interview
  transcript: StructuredInterviewTurn[];
  
  // Data generated post-interview
  report?: InterviewReport | null;

  // C3 fix: secure invite token for candidate access
  inviteToken?: string;
}

const USE_LOCAL = import.meta.env.VITE_USE_LOCAL_DB === 'true';

export const db = {
  createSession: (data: Omit<InterviewSession, 'id' | 'createdAt' | 'status' | 'transcript' | 'report' | 'inviteToken'>) => 
    USE_LOCAL ? dbLocal.createSession(data) : dbSupabase.createSession(data),

  getSession: (id: string) => 
    USE_LOCAL ? dbLocal.getSession(id) : dbSupabase.getSession(id),

  listSessions: () =>
    USE_LOCAL ? dbLocal.listSessions() : dbSupabase.listSessions(),

  completeSession: (id: string, report: InterviewReport) =>
    USE_LOCAL ? dbLocal.completeSession(id, report) : dbSupabase.completeSession(id, report),

  deleteSession: (id: string) =>
    USE_LOCAL ? dbLocal.deleteSession(id) : dbSupabase.deleteSession(id)
};
