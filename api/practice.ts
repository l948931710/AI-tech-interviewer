import { createClient } from '@supabase/supabase-js';
import { verifyAuth } from './api-auth';
import { tooManyRequestsResponse } from './rate-limit';
import { practiceTurn } from '../server/practice';

// Use the Node runtime for the Gemini SDK's outbound Live WebSocket.
export async function POST(req: Request) {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  if (!req.headers.get('Authorization')?.startsWith('Bearer ')) return new Response(null, { status: 401 });
  const auth = await verifyAuth(req);
  if (auth.error) return auth.error;
  if (auth.user.id.startsWith('candidate-') || auth.user.id === 'local-dev-hr') {
    return new Response(null, { status: 403 });
  }
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 503 });
  const admin = createClient(url, key, { auth: { persistSession: false } });
  // No HR session spend counter for personal practice. Fail closed and
  // bound both bursts and daily calls, including repeated attempts.
  for (const [seconds, max] of [[60, 12], [86400, 120]]) {
    const { data, error } = await admin.rpc('incr_rate_limit', {
      p_bucket_key: `practice:${seconds}:${auth.user.id}`, p_window_seconds: seconds,
    });
    if (error || typeof data !== 'number') return new Response(null, { status: 503 });
    if (data > max) return tooManyRequestsResponse();
  }
  return practiceTurn(req);
}
