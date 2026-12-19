# AURA · AI Tech Interviewer

AURA is a voice interviewer for engineers. Rehearse in English or Chinese with your résumé and a job description, then retry the questions that exposed gaps in your answers. Teams can also run [invited interviews](docs/SETUP.md#invited-interviews) with a shared rubric and a transcript for review.

[Try it locally](#try-it-locally) · [How it works](#how-it-works) · [Test results](#test-results) · [Setup guide](docs/SETUP.md)

## How AURA follows up

> **Candidate** — “I built a Python search tool for a parts desk. The team kept picking the wrong product variant, so I added an exact code check. We checked it against forty archived tickets. We never measured production impact.”
>
> **AURA** — “How would you measure the tool's impact in a live production environment?”
>
> **Candidate** — “I would track the fraction of requests resolved with the correct part and no repeat contact within a week. I would compare it with the existing search workflow.”

The word **would** matters. In this [Gemini 4 Live run](docs/PRACTICE_E2E.md) with a [scripted candidate](scripts/testPracticeFlow.cjs), the interviewer asks for a measurement plan because the candidate only tested the fix offline.

## Try it locally

Use Node.js 22. The built-in guide works without an account, API key, database or microphone.

```sh
git clone https://github.com/l948931710/AI-tech-interviewer.git
cd AI-tech-interviewer
npm ci
npm run practice
```

Open [the practice room](http://127.0.0.1:3002/practice) while the server is running. If port 3002 is busy, use the address printed in the terminal.

### See how a decision changes the next question

Choose **AI engineering · Agent systems** → **One customer case · Parts desk**. Select **Built-in practice guide** and **At the end**. Leave the documents blank and start the interview. The first question asks which ordering decision must stay outside the model.

| What you say | What AURA asks next |
| --- | --- |
| “I'd require the rep to confirm the exact part before placing the order.” | “The rep confirms a part, then edits the code to a similar variant. What should happen to the earlier confirmation?” |
| “I'd discard that confirmation. If the customer is unsure, I'd hand the call to a specialist.” | “In the pilot, fewer wrong parts ship, but more calls go to a specialist. How would you decide whether to expand?” |

Start a new round and answer “The server should check permissions.” The [scenario rules](src/practice/customerCase.ts) now give you two parts that match the same partial code.

## Practice for your own interview

- **Prepare an opening.** On the core Forward Deployed Engineer (FDE) and AI engineering tracks, preview a [role-specific opening](docs/SETUP.md#example-opening). AURA can ask about transferable experience when a skill appears only in the job description.
- **Talk hands-free.** Interrupt a question, ask for thinking time or request a Chinese hint during an English round. Say “That’s my answer” to submit, or opt into a six-second pause.
- **Rehearse the hard part.** Get feedback after each answer or at the end. Review recurring English edits, retry one follow-up and export your notes.

![AURA showing a follow-up about validating the Atlas index, with the original interview attempt and prior coaching available for review](docs/images/retry-follow-up.png)

*A simulated review. Even if you switch projects on a retry, you can reopen the [original answer](tests/unit/practice-dialogue.test.ts) that prompted the Atlas question.*

For model feedback, choose a local Ollama model, Gemini 3.6 Flash or Gemini 4 Live. Google receives submitted text and document excerpts when you choose Gemini. Browser speech services may also use the network. [Compare providers, voice options and data handling](docs/SETUP.md#choose-an-interviewer).

## How it works

The model can propose a follow-up. TypeScript rules decide whether to ask it, move on or end the round. The React client supports two workflows.

| | Personal practice | Invited interview |
| --- | --- | --- |
| Goal | Rehearse, get feedback and try again | Run a structured interview and review evidence across topics |
| State | The [practice session](src/practice/session.ts) saves drafts and attempts in the current tab | The server rebuilds [interview state](src/agent/memory.ts) from the transcript in Supabase Postgres |
| Next question | Scenario branches and up to one follow-up per main question | [Decision rules](api/agent/decision-engine.ts) account for missing evidence, follow-up limits and remaining time |
| Result | A suggested next exercise and exportable notes | A transcript and a report with [mode-specific scoring weights](api/agent/scoring.ts) |

### What happens when a turn goes wrong?

- **You change your mind mid-answer.** “Please don’t submit my answer” [cancels the countdown](src/practice/useVoiceTurn.ts) and keeps the draft editable. [Reloading](src/practice/Practice.tsx) leaves the mic off and waits for an explicit retry.
- **The coach overstates your contribution.** The [feedback parser](server/practiceFeedback.ts) matches quoted evidence to your answer. [Rewrite checks](src/practice/coaching.ts) flag edits such as turning “we” into “I” or 3% into 35%. AURA can offer an outline instead.
- **The connection drops during an invited interview.** [The turn handler](api/agent/next-step.ts) streams sentences over server-sent events for early playback but waits for the transcript write before signaling completion. Retrying the same request ID can recover the saved turn. A [database constraint](supabase/migrations/20260708000002_transcript_idempotency.sql) prevents duplicate rows.

## Test results

| Check | What it covers |
| --- | --- |
| [565 unit and integration tests](.github/workflows/ci.yml) | All passed locally on December 18, 2026. The suite covers turn decisions, document parsing, reconnects and scoring with mocked model calls. |
| [352 practice configurations](tests/unit/practice-matrix.test.ts) | Within that suite, seven tracks run through combinations of language, feedback timing, question sets and retries. Each round is serialized and restored as it progresses. |
| [127 browser checks](docs/PRACTICE_UX.md) | December 12, 2026. Scripted Chromium scenarios with simulated transcription and model responses, including interruptions, corrections and failed requests. |
| [2.17 s median to scheduled playback](docs/PRACTICE_E2E.md) | December 11, 2026. From clicking Submit to the first scheduled audio chunk of the next question, across 15 transitions in three Gemini Live runs. This excludes physical speaker output. |

These are developer-run checks with synthetic interview material. User outcomes, hiring accuracy and performance across microphones and accents remain unmeasured.

```sh
npm run lint
npm run test:ci
npm run build
```

[Browser test instructions](docs/SETUP.md#run-the-checks) · [Engineering review](docs/PRACTICE_REVIEW.md) · [体验复盘与边界场景](docs/PRACTICE_UX.md)
