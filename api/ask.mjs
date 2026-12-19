// Server only: answers a visitor's question about this demo's data with Claude.
// The API key is read from ANTHROPIC_API_KEY on the server and never reaches the browser.
import Anthropic from "@anthropic-ai/sdk";
import requests from "../site/data.json" with { type: "json" };

// Haiku keeps a public demo cheap. Override with CLAUDE_MODEL.
const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

// A small per-instance limit so a public link cannot easily run up the bill.
// The real ceiling is the spend limit set in the Claude Console.
const WINDOW = 10 * 60 * 1000;
const PER_VISITOR = 8;
const PER_DAY = 150;
const visitors = new Map();
let day = "";
let today = 0;

function allowed(visitor) {
  const now = Date.now();
  const stamp = new Date(now).toISOString().slice(0, 10);
  if (stamp !== day) { day = stamp; today = 0; visitors.clear(); }
  const recent = (visitors.get(visitor) ?? []).filter((at) => now - at < WINDOW);
  if (recent.length >= PER_VISITOR || today >= PER_DAY) return false;
  visitors.set(visitor, [...recent, now]);
  today += 1;
  return true;
}

const fail = (error, status) => Response.json({ error }, { status });

async function handleAsk(request, data) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && new URL(origin).host !== request.headers.get("host")))
    return fail("Cross-origin requests are disabled.", 403);
  if (!process.env.ANTHROPIC_API_KEY) return fail("Claude is not connected on this demo yet.", 503);
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 300) return fail("Ask a question of up to 300 characters.", 400);
  if (!allowed(request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"))
    return fail("Question limit reached. Try again later.", 429);
  try {
    const response = await new Anthropic().messages.create({
      model: MODEL,
      max_tokens: 1500,
      output_config: { effort: "low" },
      system: `You answer questions inside a portfolio demo. Use only the data below, which is fictional. Answer in plain words for someone who is not technical, in under 120 words, in the language of the question, without Markdown. Use the figures exactly as written. If the data does not answer the question, say so. Politely decline anything unrelated to this demo.\n\nDATA\n${data(String(body?.source ?? ""))}`,
      messages: [{ role: "user", content: question }],
    });
    if (response.stop_reason === "refusal") return fail("Claude declined this question.", 502);
    const answer = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    return Response.json({ answer }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Claude request failed:", error?.message ?? error);
    return fail("Claude is unavailable right now. Try again later.", 502);
  }
}

export const POST = (request) =>
  handleAsk(request, (source) =>
    JSON.stringify({
      taskTool: source === "jira" ? "Jira (the real workflow creates the task in both ClickUp and Jira)" : "ClickUp",
      note: "An n8n workflow sorts client requests with AI, reviews attached briefs, creates a task, drafts a reply that is never sent automatically, and sends a Telegram alert for urgent ones. The web-form path has been run live with Gemini, ClickUp, Telegram and a Gmail reply draft; the Gmail email trigger with a PDF brief has been run live too. The results below were prepared in advance.",
      requests: requests.map(({ result, ...r }) => ({ ...r, task: result.task, replyDraft: result.draft, alert: result.telegram?.text ?? null })),
    }),
  );
