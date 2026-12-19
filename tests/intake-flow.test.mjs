// Run with: npm test  (Node's built-in test runner, no extra dependencies)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { compose } = require("../workflow/compose.js");
const workflow = JSON.parse(readFileSync(new URL("../workflow/intake-flow.workflow.json", import.meta.url), "utf8"));
const siteCopy = readFileSync(new URL("../site/intake-flow.workflow.json", import.meta.url), "utf8");

const base = {
  source: "web form", from: "Ana <ana@example.com>", subject: "Checkout is broken", body: "x", brief: null,
  classification: { type: "bug_report", urgency: "urgent", summary: "Checkout fails for all customers.", urgency_reason: "lost sales", clarifying_questions: ["Which browser?"] },
  review: null,
};

test("urgent request: priority 1, bug-report tag and a Telegram alert", () => {
  const out = compose(base);
  assert.equal(out.task.priority, 1);
  assert.equal(out.task.name, "[Bug report] Checkout is broken");
  assert.deepEqual(out.task.tags, ["bug-report", "intake-flow"]);
  assert.match(out.telegram.text, /Urgent request/);
  assert.match(out.telegram.text, /lost sales/);
});

test("non-urgent request: no Telegram alert", () => {
  const out = compose({ ...base, classification: { ...base.classification, urgency: "normal" } });
  assert.equal(out.telegram, null);
  assert.equal(out.task.priority, 3);
});

test("unknown urgency falls back to normal priority", () => {
  const out = compose({ ...base, classification: { ...base.classification, urgency: "whatever" } });
  assert.equal(out.task.priority, 3);
});

test("brief review: high risk adds a tag and review questions replace classifier questions", () => {
  const out = compose({
    ...base,
    classification: { ...base.classification, type: "new_project", urgency: "normal" },
    review: { risk_level: "high", gaps: ["No budget"], vague_deadlines: [], contradictions: [], missing_acceptance_criteria: [], unstated_dependencies: [], clarifying_questions: ["What is the budget?"] },
  });
  assert.ok(out.task.tags.includes("high-risk-brief"));
  assert.match(out.task.markdown_description, /What is the budget\?/);
  assert.doesNotMatch(out.task.markdown_description, /Which browser\?/);
  assert.match(out.task.markdown_description, /- No budget/);
  assert.match(out.task.markdown_description, /- none found/);
});

test("reply draft is a draft: subject has Re:, lists the questions, never claims it was sent", () => {
  const out = compose(base);
  assert.equal(out.draft.subject, "Re: Checkout is broken");
  assert.match(out.draft.body, /1\. Which browser\?/);
});

test("reply draft without questions says everything is clear", () => {
  const out = compose({ ...base, classification: { ...base.classification, clarifying_questions: [] } });
  assert.match(out.draft.body, /Everything is clear/);
});

test("workflow: every connection points at an existing node", () => {
  const names = new Set(workflow.nodes.map((n) => n.name));
  for (const [from, c] of Object.entries(workflow.connections)) {
    assert.ok(names.has(from), `unknown source node ${from}`);
    for (const branch of c.main) for (const t of branch) assert.ok(names.has(t.node), `unknown target ${t.node}`);
  }
});

test("workflow: the Gmail reply node only creates drafts", () => {
  const gmail = workflow.nodes.find((n) => n.name === "Create Gmail Draft");
  assert.equal(gmail.parameters.resource, "draft");
  assert.equal(gmail.parameters.operation, "create");
  assert.ok(!workflow.nodes.some((n) => n.type === "n8n-nodes-base.gmail" && n.parameters.operation === "send"));
});

test("workflow: no real secrets are stored in the exported file", () => {
  const text = JSON.stringify(workflow);
  assert.doesNotMatch(text, /sk-ant-|AIza[0-9A-Za-z_-]{20,}|pk_\d{6,}|\d{8,}:[A-Za-z0-9_-]{30,}/);
});

test("the downloadable copy on the site matches the workflow file", () => {
  assert.equal(siteCopy, readFileSync(new URL("../workflow/intake-flow.workflow.json", import.meta.url), "utf8"));
});

test('Jira step runs in parallel with ClickUp and can never block the rest', () => {
  const wf = JSON.parse(readFileSync(new URL('../workflow/intake-flow.workflow.json', import.meta.url), 'utf8'));
  const jira = wf.nodes.find((n) => n.name === 'Create Jira Issue');
  assert.ok(jira, 'Jira node exists');
  assert.equal(jira.onError, 'continueRegularOutput');
  const fromCompose = wf.connections['Compose Task and Draft'].main[0].map((c) => c.node);
  assert.ok(fromCompose.includes('Create Jira Issue') && fromCompose.includes('Create ClickUp Task'));
  assert.equal(wf.connections['Create Jira Issue'], undefined, 'nothing waits on the Jira node');
});
