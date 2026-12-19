import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

import { localPracticeAllowed } from './server/localPractice';
import { attachPracticeSpeech, speechInstalled } from './server/practiceSpeech';
import fs from 'fs';
import * as dotenv from 'dotenv';

export default defineConfig(({mode, command}) => {
  const env = loadEnv(mode, '.', '');
  const practice = command === 'serve' && mode === 'practice';
  const dictation = practice && speechInstalled();
  return {
    plugins: [
      react(), 
      tailwindcss(),
      {
        name: 'local-api-routes',
        configureServer(server) {
          if (dictation && server.httpServer) attachPracticeSpeech(server.httpServer);
          // Read .env.local ONCE at server startup, not per-request
          let envLoaded = false;
          function ensureEnv() {
            if (envLoaded) return;
            try {
              const localEnv = dotenv.parse(fs.readFileSync('.env.local'));
              // Load ALL env vars so local API middleware has access to
              // GEMINI_API_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY,
              // SUPABASE_SERVICE_ROLE_KEY, etc.
              for (const [key, value] of Object.entries(localEnv)) {
                if (value && !process.env[key]) {
                  process.env[key] = value;
                }
              }
            } catch (err) {
              // ignore if file not found
            }
            envLoaded = true;
          }

          // Helper: read full request body
          async function readBody(req: any, max = Infinity): Promise<string | null> {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              size += chunk.length;
              if (size > max) return null;
              chunks.push(chunk);
            }
            // A non-ASCII character can straddle two network chunks.
            return Buffer.concat(chunks).toString('utf8');
          }

          // Helper: proxy a POST request to a Vercel-style API handler
          async function proxyToHandler(req: any, res: any, handlerPath: string, namedExport?: string) {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            try {
              ensureEnv();
              const body = await readBody(req, handlerPath.endsWith('/practice.ts') ? 200000 : Infinity);
              if (body === null) {
                res.writeHead(413).end();
                return;
              }
              const mod = await server.ssrLoadModule(handlerPath);
              const handler = namedExport ? mod[namedExport] : mod.POST || mod.default;
              
              if (!handler) {
                throw new Error(`No POST or default export found in ${handlerPath}`);
              }

              const disconnect = new AbortController();
              res.once('close', () => { if (!res.writableEnded) disconnect.abort(); });
              const fetchReq = new Request(`http://${req.headers.host}${req.url}`, {
                method: 'POST',
                headers: Object.fromEntries(Object.entries(req.headers)) as any,
                signal: disconnect.signal,
                body
              });

              const fetchRes = await handler(fetchReq);
              res.statusCode = fetchRes.status;
              fetchRes.headers.forEach((val: string, key: string) => {
                res.setHeader(key, val);
              });

              // For SSE streaming responses, pipe the body as a stream
              if (fetchRes.headers.get('Content-Type')?.includes('text/event-stream') && fetchRes.body) {
                const reader = fetchRes.body.getReader();
                const pump = async () => {
                  while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                      res.end();
                      return;
                    }
                    res.write(value);
                  }
                };
                await pump();
              } else {
                const responseText = await fetchRes.text();
                res.end(responseText);
              }
            } catch (e: any) {
              if (handlerPath.endsWith('/practice.ts')) {
                // Keep upstream errors, provider URLs and personal practice
                // data out of the development console and the response.
                if (res.destroyed || res.writableEnded) return;
                if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' });
                res.end();
                return;
              }
              console.error(`Local API Proxy Error (${handlerPath}):`, e);
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: e.message || "Internal server error" }));
            }
          }

          const calls: number[] = [];
          const providerChecks: number[] = [];
          server.middlewares.use('/api/practice', (req, res) => {
            if (!practice) return void proxyToHandler(req, res, '/api/practice.ts');
            if (!localPracticeAllowed(req)) {
              res.writeHead(403).end();
              return;
            }
            const now = Date.now();
            // Detecting available local models is not a coaching request.
            if (req.url !== '/' && req.url !== '/providers') {
              res.writeHead(404).end();
              return;
            }
            const bucket = req.url === '/providers' ? providerChecks : calls;
            while (bucket.length && now - bucket[0] >= 60000) bucket.shift();
            if (bucket.length >= 12) {
              res.writeHead(429).end();
              return;
            }
            bucket.push(now);
            void proxyToHandler(req, res, '/server/practice.ts', 'localPracticeTurn');
          });

          // Route: /api/generate (LLM evaluation, non-streaming)
          server.middlewares.use('/api/generate', (req, res) => {
            proxyToHandler(req, res, '/api/generate.ts');
          });

          // Route: /api/tts-stream (TTS audio, SSE streaming)
          server.middlewares.use('/api/tts-stream', (req, res) => {
            proxyToHandler(req, res, '/api/tts-stream.ts');
          });

          // Route: /api/generate-report (Server-side report generation)
          server.middlewares.use('/api/generate-report', (req, res) => {
            proxyToHandler(req, res, '/api/generate-report.ts');
          });

          // Route: /api/agent/start (First question)
          server.middlewares.use('/api/agent/start', (req, res) => {
            proxyToHandler(req, res, '/api/agent/start.ts');
          });

          // Route: /api/agent/next-step (Follow up evaluation and next question)
          server.middlewares.use('/api/agent/next-step', (req, res) => {
            proxyToHandler(req, res, '/api/agent/next-step.ts');
          });

          // Route: /api/agent/generate-invite (Token generation for interview links)
          server.middlewares.use('/api/agent/generate-invite', (req, res) => {
            proxyToHandler(req, res, '/api/agent/generate-invite.ts');
          });

          // Route: /api/agent/update-status (Session status transitions)
          server.middlewares.use('/api/agent/update-status', (req, res) => {
            proxyToHandler(req, res, '/api/agent/update-status.ts');
          });

          // Route: /api/agent/load-session
          server.middlewares.use('/api/agent/load-session', (req, res) => {
            proxyToHandler(req, res, '/api/agent/load-session.ts');
          });

          // Route: /api/send-report-email (server-side EmailJS proxy)
          server.middlewares.use('/api/send-report-email', (req, res) => {
            proxyToHandler(req, res, '/api/send-report-email.ts');
          });
        }
      }
    ],
    define: {
      'import.meta.env.PRACTICE_LOCAL': JSON.stringify(practice),
      'import.meta.env.PRACTICE_DICTATION': JSON.stringify(dictation),
      'import.meta.env.PRACTICE_CONFIGURED': JSON.stringify(practice && !!(env.GEMINI_API_KEY || env.API_KEY)),
      // Remove GEMINI_API_KEY from frontend bundle.
      // API_KEY might still be needed if other logic expects it, 
      // but ideally frontend should not have any raw keys.
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // proxy removed to avoid overriding our custom local API plugin
    },
  };
});
