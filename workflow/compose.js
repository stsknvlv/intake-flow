// Pure function shared by the n8n "Compose" Code node and the demo data builder.
// Input: { source, from, subject, body, brief, classification, review }
// Output: { task, draft, telegram }
function compose(i) {
  const c = i.classification;
  const r = i.review || null;
  const prio = { urgent: 1, high: 2, normal: 3, low: 4 }[c.urgency] || 3;
  const prioLabel = { 1: 'Urgent', 2: 'High', 3: 'Normal', 4: 'Low' }[prio];
  const typeLabel = {
    new_project: 'New project', change_request: 'Change request',
    bug_report: 'Bug report', question: 'Question', other: 'Other'
  }[c.type] || 'Other';

  const bullets = (arr) => (arr && arr.length ? arr.map((x) => '- ' + x).join('\n') : '- none found');
  const sections = [];
  sections.push('**Summary**\n' + c.summary);
  sections.push('**Urgency:** ' + prioLabel + ' (' + c.urgency_reason + ')');
  sections.push('**From:** ' + i.from + ' via ' + i.source);
  if (r) {
    sections.push('**Brief risk level:** ' + r.risk_level);
    sections.push('**Gaps**\n' + bullets(r.gaps));
    sections.push('**Vague deadlines**\n' + bullets(r.vague_deadlines));
    sections.push('**Contradictions**\n' + bullets(r.contradictions));
    sections.push('**Missing acceptance criteria**\n' + bullets(r.missing_acceptance_criteria));
    sections.push('**Unstated dependencies**\n' + bullets(r.unstated_dependencies));
  }
  const questions = r && r.clarifying_questions && r.clarifying_questions.length
    ? r.clarifying_questions
    : (c.clarifying_questions || []);
  sections.push('**Open questions**\n' + (questions.length ? questions.map((q, n) => (n + 1) + '. ' + q).join('\n') : '- none'));

  const task = {
    name: '[' + typeLabel + '] ' + i.subject,
    markdown_description: sections.join('\n\n'),
    priority: prio,
    tags: [c.type.replace('_', '-'), 'intake-flow'].concat(r && r.risk_level === 'high' ? ['high-risk-brief'] : [])
  };

  const lines = ['Hi,', '', 'Thank you for getting in touch. Here is how I understood your request: ' + c.summary];
  if (questions.length) {
    lines.push('', 'To plan this properly, I need a few clarifications:', '');
    questions.forEach((q, n) => lines.push((n + 1) + '. ' + q));
  } else {
    lines.push('', 'Everything is clear on my side. I will confirm next steps shortly.');
  }
  lines.push('', 'Once I have your answers I will come back with a plan and timeline.', '', 'Best regards');
  const draft = { subject: 'Re: ' + i.subject, body: lines.join('\n') };

  const telegram = c.urgency === 'urgent'
    ? { text: '🚨 Urgent request\n' + i.subject + '\nFrom: ' + i.from + '\n' + c.summary + '\nWhy urgent: ' + c.urgency_reason }
    : null;

  return { task: task, draft: draft, telegram: telegram };
}
if (typeof module !== 'undefined') module.exports = { compose };
