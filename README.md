# Intake Flow

An n8n workflow that triages incoming client requests and checks attached briefs, plus a public demo page.

**What it does**

1. A client email (Gmail, label `intake`) or a web form submission arrives.
2. Gemini classifies it: type, urgency, short summary.
3. If a brief is attached (PDF) or pasted, Gemini reviews it: gaps, vague deadlines, contradictions, missing acceptance criteria, unstated dependencies.
4. A ClickUp task is created with priority, summary, risks and open questions.
5. A Gmail **draft** with clarifying questions is prepared. It is never sent automatically.
6. Urgent requests trigger a Telegram message with a link to the task.

## Public demo

**Live demo:** https://intake-flow-demo.vercel.app

`site/` is a static page (no build step) that explains the workflow and lets visitors run it on six synthetic requests. Results are precomputed, so pressing "Show result" triggers no AI or API call. The page also offers the workflow JSON for download, and an optional "Ask Claude" box (`api/ask.mjs`, Claude `claude-haiku-5-5`, rate limited, answers only from the six sample requests) that says "not connected" until `ANTHROPIC_API_KEY` is set.

The precomputed results are not hand-typed task text: `tools/build-demo-data.mjs` runs the same `compose()` function that the workflow's Code node uses over the sample AI outputs in `samples/samples.json`. The AI outputs themselves are authored samples following the exact JSON schema requested in the workflow's prompts. To replace them with real model output, run the samples through your local n8n and paste the parsed results into `samples/samples.json`.

The header has a "Tasks go to" switcher (ClickUp or Jira). The real workflow creates the task in both ClickUp and Jira (verified live, in a Jira project `IFDEMO`); the switch only changes which one the page shows. `?source=jira` opens it pre-selected.

Deploy on Vercel: import the repo, no framework, no build command; `vercel.json` sets the output directory to `site`.

## Run the workflow locally

Requirements: self-hosted n8n 2.x (`npx n8n`; it needs Node 24 or newer, and Node versions without prebuilt native modules, such as 26, fail to install), free accounts for Gemini, ClickUp, Telegram and Gmail.

1. Start n8n and open http://localhost:5678.
2. Import `workflow/intake-flow.workflow.json` (Workflows, Import from file).
3. Create credentials and select them in the nodes:
   - **Google Gemini (PaLM) API**: free API key from Google AI Studio.
   - **Gmail OAuth2**: for the trigger and the draft node.
   - **ClickUp**: a Header Auth credential, name `Authorization`, value is your personal API token.
   - **Telegram**: bot token from BotFather.
   - **Jira** (optional step, delete the node if unused): a Basic Auth credential, user is your Atlassian e-mail, password is an API token from https://id.atlassian.com/manage-profile/security/api-tokens. A Jira failure never blocks the other steps.
4. Replace placeholders: Gmail label ID in the trigger, ClickUp list ID in the task URL, Telegram chat ID, Jira site and project key in the Jira node URL and body.
5. Test the form path:

```powershell
curl.exe -X POST http://localhost:5678/webhook-test/intake -H "Content-Type: application/json" -d "{\"name\":\"Dana\",\"email\":\"dana@example.com\",\"subject\":\"Checkout broken\",\"message\":\"500 error at payment since this morning, campaign is live.\"}"
```

Add a `brief` field with pasted brief text to exercise the review branch.

## Repository layout

| Path | Purpose |
| --- | --- |
| `workflow/intake-flow.workflow.json` | Importable n8n workflow (generated) |
| `workflow/compose.js` | Task and draft composition logic, shared by the workflow and the demo build |
| `tools/build-workflow.mjs` | Generates the workflow JSON, holds the Gemini prompts |
| `tools/build-demo-data.mjs` | Builds `site/data.json` |
| `samples/samples.json` | Synthetic requests, briefs and sample AI outputs |
| `site/` | Static demo page |

`npm run build` regenerates the workflow JSON and demo data.

## Design decisions

- **Draft, never send.** Client replies stay under the manager's control.
- **Two AI calls at most** per request (classify, review), to stay within the Gemini free tier. Task text and draft are composed by deterministic code.
- **Strict JSON from Gemini** (`responseMimeType: application/json`) and a Code node that fails loudly on invalid output.
- **Plain HTTP Request for ClickUp and Gemini**, so the exact API calls are visible and reviewable.
- **No secrets in the repo.** Credentials live in n8n.

## Status and limits

- Verified: the workflow JSON imports into a local n8n 2.49.9 (CLI import succeeds), every node type and version exists in that release, and the Code nodes (normalize, parse, compose) were run end to end on the sample data outside n8n.
- Verified live (19 December 2026, local n8n 2.49.9): the web-form path end to end. A made-up urgent request ("Checkout is broken") was classified by Gemini, became a ClickUp task (priority urgent, tags bug-report and intake-flow) and triggered a Telegram alert with the task link. The live run found that the Gemini model first used in the workflow had been retired by Google; it now uses `gemini-3.5-flash-lite`. A Gemini call takes about a minute with that model.
- Also verified live (same day): a request with a vague brief went through the brief-review branch (ClickUp task tagged `high-risk-brief`) and the workflow created a Gmail reply draft in a real mailbox. The draft is only created, never sent.
- Also verified live (same day): the Jira step. The same task is created in a real Jira project (`IFDEMO`) next to the ClickUp task: an urgent test email became a Jira issue with priority Highest and the labels `bug-report` and `intake-flow`.
- Also verified live (same day): the Gmail *trigger*. A test email with a PDF brief, labelled `Intake`, was picked up by the trigger, the PDF text was extracted, Gemini reviewed it, and the workflow created a ClickUp task tagged `high-risk-brief` plus a Gmail reply draft. The live run found two settings that matter: the trigger must have Simplify off and Download Attachments on, otherwise the PDF is silently skipped (the generated workflow now sets both).
- Tests: `npm test` checks the task, draft and alert logic and the exported workflow (connections, drafts only, no secrets).
- Only PDF attachments are extracted; other formats can be pasted into the form's `brief` field.
- Scanned (image-only) PDFs need OCR and are not supported.
