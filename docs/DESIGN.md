# Intake Flow: design notes

## Goal
Show a manager-level automation: structured triage of client intake with AI assistance, human approval kept for anything client-facing.

## Flow
Gmail Trigger / Webhook -> normalize to one shape -> Gemini classify -> (brief attached?) Gemini review -> compose task and draft (Code) -> ClickUp task -> Gmail draft; ClickUp task -> urgent? -> Telegram.

## Data contract
Common item: `source, from, replyTo, threadId, subject, body, brief, hasBrief`.
Classification: `type, urgency, summary, urgency_reason, clarifying_questions`.
Review: `risk_level, gaps, vague_deadlines, contradictions, missing_acceptance_criteria, unstated_dependencies, clarifying_questions`.

## Free-tier constraints
Gemini free tier is rate limited, so at most two calls per request. n8n is self-hosted locally. ClickUp, Gmail, Telegram free plans suffice.

## Public demo
Static site on Vercel, precomputed data, no server code, no keys.

## Verification log
Import into n8n 2.49.9 and node type/version checks passed; Code-node logic was exercised on sample data. Live runs with credentials are still pending.
