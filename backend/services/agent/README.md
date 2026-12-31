# Locken web agent

Use **Agent** on Home or Assistant. A typed goal or a reviewed voice transcript starts the same workflow. For example, try “راجع مهامي المفتوحة واحفظ ملخصها في مهمة بعنوان مراجعة الأسبوع بكرة”.

## Runtime

- The web client and Express server need the same release. Deploy the server first. Existing clients can keep using `POST /api/agent`.
- Requires the existing `agent_confirmations` table and `claim_agent_confirmation` RPC, plus the tables used by selected tools. Both are in the baseline schema. Check existing installations against `migrations/agent-confirmations.sql`. Never replay the baseline against a live project.
- A signed-in `POST /api/agent/run` consumes one daily request. Inputs are message, lang and an IANA timeZone. The NDJSON response streams the plan, read activity, summaries and a terminal event (review, question, done or error). Voice transcription is separately metered.
- Only the goal enters planning. Up to six calls are validated before execution. Reads run first. Saved open-task summaries use the retrieved titles and deadlines directly. Other summaries use a tool-free synthesis pass. Only the text of a summary can flow into the notes field of a preplanned task. Search, calendar and task data may be processed by cloud services. No arbitrary shell or desktop commands are exposed.
- Each pending sequence uses an internal `agent_sequence` row. Only its first change can be claimed via `POST /api/agent/confirm` with an id. Success creates a fresh five-minute approval for the next step. Failure or uncertainty stops the sequence. No automatic replay. The claim is atomic, but business writes and receipts are separate commits. Check account data after an uncertain result.
- The tab remembers only the current approval ID per account. Reopen Agent to check it with `GET /api/agent/review/:id`. DELETE on that URL cancels a pending sequence. It cannot undo completed work. Closing a tab during initial planning does not create a background job.

## Local checks

Run `npm run test:agent` in backend and `npm test` in frontend. For browser checks start frontend with `npm run dev -- --host 127.0.0.1 --port 5176 --strictPort`. From backend run `node scripts/verify-agent-ui.js`, optionally setting `BRAVE_PATH` to the browser executable. The script uses the local router with fake auth, model responses, microphone and database. It never requires a production login.
