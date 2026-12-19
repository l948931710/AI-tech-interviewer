# Running AURA

[Back to the project](../README.md) · [Interviewers](#choose-an-interviewer) · [Voice](#speak-hands-free) · [Data](#manage-your-data) · [Invites](#invited-interviews) · [Tests](#run-the-checks)

## Start a practice session

From the repository root, use Node.js 22 and run `npm ci` once. Start the practice server with `npm run practice` and open [the practice room](http://127.0.0.1:3002/practice). Keep the terminal open. If the browser reports a refused connection, restart the command and check the port Vite prints. When the port changes, use the new address with `/practice` appended.

For a first session, leave **Read questions aloud** off, choose **Built-in practice guide** and type your answers. This path needs no credentials. To rehearse a specific role, try the following.

1. **Pick a focus.** The default is an English Forward Deployed AI Engineer interview. Choose **AI engineering · Agent systems** for agent design. Other tracks cover projects, behavioral interviews, ML fundamentals and ML system design. Quick rounds cover three topics and full rounds cover six. **My questions** follows your own 1–12 questions in order, one per line, without adding follow-ups.
2. **Add materials.** Upload or paste the résumé and job description separately. Use **Review & edit** to remove personal details and check the extracted text. The browser reads searchable PDF, DOCX, UTF-8 TXT and Markdown. Each file can be up to 10 MiB and 60,000 characters. PDFs can have up to 50 pages and need a text layer.
3. **Choose an opening.** On either core engineering track, preview **Opening question** and expand **Plan your introduction**. The introduction uses one topic. You can also start directly with a project or agent design question. Scenario sets, the parts desk case and custom questions keep their own openings.
4. **Decide when to get feedback.** Choose **After each answer** to pause and retry, or **At the end** for an uninterrupted round. Ask for clarification, a slower replay or time to think without spending an attempt. During an English interview, **Clarify question → 中文提示** gives a one-time hint while keeping English dictation.
5. **Rehearse again.** The optional wrap-up lets you ask up to three ungraded questions about a fictional team. In review, **English to rehearse** links recurring edits to the questions where they appeared. Retry up to five total attempts per question. Correcting an expression removes it from that question's recap. **Save notes** downloads a text file.

### Example opening

Paste “Work with customers to improve parts ordering.” into **Job description** on the default track. Choose **Intro · Customer discovery** if several options appear.

> Tell me a little about yourself. What experience has prepared you to turn customer needs into working software?

For a 60–90 second answer, name one customer problem, your own decision, what you observed and how it relates to the role. The time is a suggestion. AURA uses [recognized duties](../src/practice/introduction.ts) and [shared topics](../src/practice/materials.ts) to select prompts. Check the preview when a job description uses specialized vocabulary.

## Choose an interviewer

| Selection | How to enable it | What it does |
| --- | --- | --- |
| Built-in practice guide | Select it in **Interviewer**. | Runs in the browser with self-review prompts, English phrase checks and targeted exercises. |
| Local AI | Run Ollama with `llama3.2:latest` installed. Set `PRACTICE_OLLAMA_MODEL` in `.env.local` to use another installed tag. | The practice server selects the detected model by default on a fresh setup. It processes text on this computer and uses browser playback. |
| Gemini 3.6 Flash | Set `GEMINI_API_KEY` in `.env.local` and restart. | `gemini-3.6-flash` provides text coaching and follow-ups. The browser reads questions aloud if requested. |
| Gemini 4 Live | Use the same server key with access to `gemini-4-live`. | Coaching uses a Live connection. **Read questions aloud** requests streamed audio separately. The app transcribes your answer before sending it for feedback. |

The key belongs on the server. Keep it out of browser variables and version control. Select Gemini explicitly to send submitted answers, questions, relevant history and material excerpts to Google. Charges may apply. The [hosted practice endpoint](../api/practice.ts) additionally requires a signed-in Supabase user and the [rate-limit migration](../supabase/migrations/20260708000001_rate_limiting.sql). It rejects candidate invite tokens and local development identities.

**If feedback fails**, the draft stays editable. Retry, use the guide once or continue with it. **Continue with Local AI** moves subsequent coaching and playback to Ollama and the browser when available. **Retry with Flash** keeps Live voice while switching feedback to Flash. Each explicit retry can incur another request. Refreshing the tab does not resubmit an answer.

**If Live speech differs from the screen**, follow the displayed question. Each uncached reading sends the line to Google on a separate connection. The app can replay a completed reading of the current question from memory and skips caching when it detects a wording mismatch.

## Speak hands-free

Manual mode lets you tap **Speak**, stop the microphone, edit and submit with the button or Cmd/Ctrl + Enter. Pauses never submit an answer in this mode.

On a browser with voice input, **Set up a hands-free mock** enables playback, end-of-round feedback and voice commands. **Start interview** activates the microphone, including during playback. Use headphones to reduce echo.

| Control | Behavior |
| --- | --- |
| **Hands-free · Command** | Say “That’s my answer” or “回答完毕” to submit. Silence alone leaves the answer open. |
| **Hands-free · 6s pause** | A finalized answer can also submit after six seconds of quiet. Continue speaking to reset the countdown or stop the mic to edit. |
| **Wrap-up** | Say “That’s my question” to ask or “No more questions” to finish. |
| **Switch tabs or reload** | Dictation stops. Re-enable hands-free mode when you return. |

### Optional local transcription

If browser recognition disconnects, install the English and Chinese fallback once, then restart the practice server.

```sh
npm run practice:voice
npm run practice
```

The [installer](../scripts/practice-speech/install.cjs) installs sherpa-onnx and verifies a 128 MiB X-ASR archive before extraction. It requires a supported native Node package and `tar` with bzip2 support. The standard build skips this download.

When browser recognition reports a network error, wait for **On-device dictation** before speaking. The local decoder receives microphone audio through a loopback WebSocket and processes it in memory. Check any partial draft before reactivating. A denied microphone permission still requires a browser or system permission change.

## Manage your data

- **Tab storage.** Once you start, the current round, extracted text, draft and attempts go into `sessionStorage` for recovery. **Clear session** removes that tab's copy. **New interview** clears answers and brings settings and materials back to setup. Downloaded notes remain on disk.
- **Optional history.** **Save practice focus** keeps a random round ID and focus categories for up to eight rounds in this browser. **Forget history** removes those entries.
- **Documents.** Practice extracts text in the browser. For model feedback, the résumé, job description and notes share a 10,000-character budget. Excerpts preserve both ends of longer inputs. The Ollama request may use shorter excerpts.
- **Speech and feedback.** Browser recognition and playback may contact external services. To avoid sending practice content to those services or a cloud coach, use typed answers, the built-in guide and playback off. Personal practice does not save recordings or write to recruiter interview tables.

## Invited interviews

The recruiter workflow has separate authentication, storage and evaluation. Use a configured Supabase project with a recruiter account, invite-token tables and functions, usage logging, policies and the [session migrations](../supabase/migrations). The personal practice path above works independently.

1. Use [the environment template](../.env.example) to set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` in `.env.local`. Keep the service role key and Gemini key server-side.
2. Run `npm run dev` and open [the recruiter portal](http://localhost:3000/hr). Create a résumé deep dive, behavioral interview, ML fundamentals screen or ML system design interview. Configure language, follow-up depth and a 10–40 minute duration.
3. Use the generated invite link to enter the candidate flow. After the interview, review the transcript alongside the report. The model scores six dimensions. When per-claim scores are available, [the scorer](../api/agent/scoring.ts) weights them by mode and claim importance. The [report metadata](../api/generate-report.ts) records the model, rubric version, prompt version and scoring formula. The scores need human review.

### Database prerequisites

- Review the duplicate-row preflight in the [transcript migration](../supabase/migrations/20260708000002_transcript_idempotency.sql) before applying it to existing data. The migration deletes duplicate requests before adding the unique constraint.
- Apply the [interview mode migration](../supabase/migrations/20260804000003_interview_modes.sql) before creating sessions with the new fields. The [prompt version migration](../supabase/migrations/20260805000004_prompt_version.sql) expects the [usage log table](../scripts/add-llm-usage-logs.sql) to exist already.
- For an existing Docker-backed local stack, `npm run db:local` starts Supabase and `npm run dev:localdb` starts the [login-free development server](../scripts/dev-localdb.sh) on port 3001. It binds to all interfaces. Keep it on an isolated development network. Stop the database with `npm run db:local:stop`.
- A fresh local database may hit an ordering issue. The [local seed](../supabase/local-bootstrap.sql) creates the usage log table after migrations, but the prompt version migration needs it earlier. Keep this seed local. It includes policies that may already exist in a hosted project.

The [invited session limits](../api/rate-limit.ts) use estimated cost and call counts. The optional thresholds are `MAX_SESSION_COST_USD` and `MAX_SESSION_LLM_CALLS` with defaults of 2 USD and 250 calls. Personal practice has separate request limits.

## Run the checks

```sh
npm run lint
npm run test:ci
npm run build
```

The [CI workflow](../.github/workflows/ci.yml) runs TypeScript checks, unit and integration tests, then a production build. The live [evaluation suite](../tests/eval) requires a Gemini key and runs separately with `npx vitest run tests/eval`. It can consume API quota.

For optional browser checks, install Playwright and Chromium separately. The [browser harness](../scripts/testPracticeFlow.cjs) expects the practice server at `127.0.0.1:3002`. For simulated runs, stop any existing practice server, run `GEMINI_API_KEY=fixture npm run practice` in a POSIX shell to expose the mocked provider options, and use a second terminal for the checks.

```sh
node scripts/testPracticeFlow.cjs --intro
node scripts/testPracticeFlow.cjs
node scripts/testPracticeFlow.cjs --built
```

The last command uses the local production build and can run without the server. Use synthetic material for test runs. The [test log](PRACTICE_E2E.md) lists separate flags for real providers and documents the timing measurements.
