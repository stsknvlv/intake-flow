# Intake Flow: two-minute walkthrough

Live: https://intake-flow-demo.vercel.app (six made-up requests; nothing is sent anywhere).

1. **One line:** "It sorts incoming client requests and prepares the reply for you."
2. **Pick "Checkout is down"**, press Show result. Show the urgent priority, the ClickUp task, the Telegram alert and the drafted reply.
3. **Pick a request with a brief attached.** Show the risks and open questions it found (vague deadline, missing acceptance criteria).
4. **Point out** that the reply is a Gmail draft and is never sent without a person.
5. **Workflow section:** download the n8n workflow JSON to show it is a real, importable workflow.
6. **Ask Claude** (once the key is set) about the sample requests.

Honest limits to mention: the web-form path was run live (Gemini, a ClickUp task, a Telegram alert, the brief review and a real Gmail reply draft), but the Gmail email trigger (a client email arriving, with a PDF brief) has not been run against a real account. Results on the page are precomputed. A Gemini call takes about a minute with the current model.
