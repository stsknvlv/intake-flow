// Generates workflow/intake-flow.workflow.json (importable into n8n) from readable sources.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const composeSrc = readFileSync(join(root, 'workflow/compose.js'), 'utf8')
  .replace(/if \(typeof module[\s\S]*$/, '').trim();

export const CLASSIFY_PROMPT = [
  'You triage incoming client requests for a delivery manager.',
  'Return ONLY JSON with these keys:',
  'type: one of new_project, change_request, bug_report, question, other;',
  'urgency: one of urgent, high, normal, low (urgent = business loss or hard deadline within days);',
  'summary: one or two sentences;',
  'urgency_reason: a short phrase;',
  'clarifying_questions: up to 3 questions, only if the request has no brief to review, otherwise [].',
  'Request:'
].join('\n');

export const REVIEW_PROMPT = [
  'You review a client brief or spec for a delivery manager. Be concrete and quote the brief where possible.',
  'Return ONLY JSON with these keys, each a list of short strings unless noted:',
  'risk_level (string: low, medium or high);',
  'gaps; vague_deadlines; contradictions; missing_acceptance_criteria; unstated_dependencies;',
  'clarifying_questions (the questions the manager should send to the client, most important first, max 6).',
  'Use [] when nothing applies. Do not invent facts that are not in the text.',
  'Brief:'
].join('\n');

const geminiBody = (prompt, textExpr) =>
  '={{ JSON.stringify({ contents: [{ parts: [{ text: ' + JSON.stringify(prompt + '\n') + ' + ' + textExpr + ' }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }) }}';

const MODEL_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
const geminiCred = { googlePalmApi: { id: 'REPLACE', name: 'Google Gemini (PaLM) Api account' } };

const normalizeGmail = `// Gmail Trigger item + optional extracted PDF text -> common shape
const mail = $('Gmail Trigger').item.json;
const from = (mail.from && (mail.from.text || (mail.from.value && mail.from.value[0] && mail.from.value[0].address))) || mail.From || 'unknown';
const subject = mail.subject || mail.Subject || '(no subject)';
const body = mail.text || mail.snippet || '';
const brief = ($json.text || '').trim();
const addr = (from.match(/<(.+?)>/) || [null, from])[1];
return [{ json: { source: 'Gmail', from, replyTo: addr, threadId: mail.threadId || null, subject, body, brief: brief || null, hasBrief: brief.length > 0 } }];`;

const normalizeForm = `// Webhook form payload -> common shape
const b = $json.body || $json;
const brief = (b.brief || '').trim();
return [{ json: { source: 'web form', from: b.name ? b.name + ' <' + b.email + '>' : b.email, replyTo: b.email, threadId: null, subject: b.subject || '(no subject)', body: b.message || '', brief: brief || null, hasBrief: brief.length > 0 } }];`;

const parse = (key, prevExpr) => `// Parse Gemini JSON output
const raw = $json.candidates[0].content.parts[0].text;
let data;
try { data = JSON.parse(raw); } catch (e) { throw new Error('Gemini returned invalid JSON: ' + raw.slice(0, 200)); }
const prev = ${prevExpr};
return [{ json: Object.assign({}, prev, { ${key}: data }) }];`;

const composeCode = `${composeSrc}

const input = $json;
const out = compose(input);
return [{ json: Object.assign({}, input, out) }];`;

const node = (name, type, typeVersion, position, parameters, extra = {}) => ({
  parameters, id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, type, typeVersion, position, ...extra
});

const nodes = [
  node('Gmail Trigger', 'n8n-nodes-base.gmailTrigger', 1.2, [0, 0], {
    pollTimes: { item: [{ mode: 'everyMinute' }] },
    simple: false,
    filters: { labelIds: ['REPLACE_WITH_INTAKE_LABEL_ID'] },
    options: { downloadAttachments: true }
  }, { credentials: { gmailOAuth2: { id: 'REPLACE', name: 'Gmail account' } } }),
  node('Extract Brief (PDF)', 'n8n-nodes-base.extractFromFile', 1, [260, 0],
    { operation: 'pdf', binaryPropertyName: 'attachment_0', options: {} },
    { onError: 'continueRegularOutput', notes: 'Skipped quietly when the email has no PDF attachment.' }),
  node('Normalize Gmail', 'n8n-nodes-base.code', 2, [520, 0], { jsCode: normalizeGmail }),
  node('Web Form Webhook', 'n8n-nodes-base.webhook', 2, [0, 220],
    { httpMethod: 'POST', path: 'intake', responseMode: 'onReceived', options: {} }),
  node('Normalize Form', 'n8n-nodes-base.code', 2, [520, 220], { jsCode: normalizeForm }),
  node('Intake', 'n8n-nodes-base.noOp', 1, [780, 110], {}),
  node('Classify Request (Gemini)', 'n8n-nodes-base.httpRequest', 4.2, [1040, 110], {
    method: 'POST', url: MODEL_URL,
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi',
    sendBody: true, specifyBody: 'json',
    jsonBody: geminiBody(CLASSIFY_PROMPT, '"Subject: " + $json.subject + "\\nFrom: " + $json.from + "\\n\\n" + $json.body + ($json.hasBrief ? "\\n\\n[A brief is attached and will be reviewed separately.]" : "")'),
    options: {}
  }, { credentials: geminiCred }),
  node('Parse Classification', 'n8n-nodes-base.code', 2, [1300, 110],
    { jsCode: parse('classification', "$('Intake').item.json") }),
  node('Has Brief?', 'n8n-nodes-base.if', 1, [1560, 110],
    { conditions: { boolean: [{ value1: '={{ $json.hasBrief }}', value2: true }] } }),
  node('Review Brief (Gemini)', 'n8n-nodes-base.httpRequest', 4.2, [1820, 20], {
    method: 'POST', url: MODEL_URL,
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi',
    sendBody: true, specifyBody: 'json',
    jsonBody: geminiBody(REVIEW_PROMPT, '$json.brief'),
    options: {}
  }, { credentials: geminiCred }),
  node('Parse Review', 'n8n-nodes-base.code', 2, [2080, 20],
    { jsCode: parse('review', "$('Parse Classification').item.json") }),
  node('Compose Task and Draft', 'n8n-nodes-base.code', 2, [2340, 110], { jsCode: composeCode }),
  node('Create ClickUp Task', 'n8n-nodes-base.httpRequest', 4.2, [2600, 110], {
    method: 'POST',
    url: 'https://api.clickup.com/api/v2/list/REPLACE_WITH_CLICKUP_LIST_ID/task',
    authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
    sendBody: true, specifyBody: 'json',
    jsonBody: '={{ JSON.stringify($json.task) }}',
    options: {}
  }, { credentials: { httpHeaderAuth: { id: 'REPLACE', name: 'ClickUp API token' } } }),
  node('Create Jira Issue', 'n8n-nodes-base.httpRequest', 4.2, [2600, 330], {
    method: 'POST',
    url: 'https://REPLACE_WITH_JIRA_SITE.atlassian.net/rest/api/3/issue',
    authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth',
    sendBody: true, specifyBody: 'json',
    jsonBody: '={{ JSON.stringify({ fields: { project: { key: "REPLACE_WITH_JIRA_PROJECT_KEY" }, issuetype: { name: "Task" }, summary: $json.task.name, labels: $json.task.tags, priority: { name: ({ 1: "Highest", 2: "High", 3: "Medium", 4: "Low" })[$json.task.priority] || "Medium" }, description: { type: "doc", version: 1, content: $json.task.markdown_description.split(/\\n\\n+/).map(function (p) { return { type: "paragraph", content: [{ type: "text", text: p }] }; }) } } }) }}',
    options: {}
  }, { onError: 'continueRegularOutput', credentials: { httpBasicAuth: { id: 'REPLACE', name: 'Jira API (email + token)' } },
       notes: 'Creates the same task in Jira. A Jira failure never blocks the ClickUp task, the draft or the alert.' }),
  node('Create Gmail Draft', 'n8n-nodes-base.gmail', 2.1, [2860, 20], {
    resource: 'draft', operation: 'create',
    subject: "={{ $('Compose Task and Draft').item.json.draft.subject }}",
    emailType: 'text',
    message: "={{ $('Compose Task and Draft').item.json.draft.body }}",
    options: { sendTo: "={{ $('Compose Task and Draft').item.json.replyTo }}" }
  }, { credentials: { gmailOAuth2: { id: 'REPLACE', name: 'Gmail account' } }, notes: 'Creates a DRAFT only. Nothing is sent automatically.' }),
  node('Urgent?', 'n8n-nodes-base.if', 1, [2860, 220], {
    conditions: { string: [{ value1: "={{ $('Compose Task and Draft').item.json.classification.urgency }}", value2: 'urgent' }] }
  }),
  node('Telegram Alert', 'n8n-nodes-base.telegram', 1.2, [3120, 220], {
    chatId: 'REPLACE_WITH_TELEGRAM_CHAT_ID',
    text: "={{ $('Compose Task and Draft').item.json.telegram.text + '\\nTask: ' + $json.url }}",
    additionalFields: {}
  }, { credentials: { telegramApi: { id: 'REPLACE', name: 'Telegram bot' } } })
];

const link = (from, to, fromIdx = 0) => ({ from, to, fromIdx });
const links = [
  link('Gmail Trigger', 'Extract Brief (PDF)'), link('Extract Brief (PDF)', 'Normalize Gmail'),
  link('Web Form Webhook', 'Normalize Form'),
  link('Normalize Gmail', 'Intake'), link('Normalize Form', 'Intake'),
  link('Intake', 'Classify Request (Gemini)'), link('Classify Request (Gemini)', 'Parse Classification'),
  link('Parse Classification', 'Has Brief?'),
  link('Has Brief?', 'Review Brief (Gemini)', 0), link('Has Brief?', 'Compose Task and Draft', 1),
  link('Review Brief (Gemini)', 'Parse Review'), link('Parse Review', 'Compose Task and Draft'),
  link('Compose Task and Draft', 'Create ClickUp Task'), link('Compose Task and Draft', 'Create Jira Issue'),
  link('Create ClickUp Task', 'Create Gmail Draft'), link('Create ClickUp Task', 'Urgent?'),
  link('Urgent?', 'Telegram Alert', 0)
];
const connections = {};
for (const l of links) {
  connections[l.from] ??= { main: [] };
  const m = connections[l.from].main;
  while (m.length <= l.fromIdx) m.push([]);
  m[l.fromIdx].push({ node: l.to, type: 'main', index: 0 });
}

const workflow = {
  name: 'Intake Flow',
  nodes, connections,
  settings: { executionOrder: 'v1' },
  meta: { templateCredsSetupCompleted: false }
};
writeFileSync(join(root, 'workflow/intake-flow.workflow.json'), JSON.stringify(workflow, null, 2) + '\n');
console.log('workflow written:', nodes.length, 'nodes');
