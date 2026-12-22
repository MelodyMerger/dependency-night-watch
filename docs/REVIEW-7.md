# Review 7: found in real cycles

A real cycle updated minimist, and a killed cycle resumed at the mechanic and finished lodash. Then the Gemini free tier answered 429 (requests per minute) and these showed up:

1. The night must survive rate limits. Wrap the fetch or provider used by the triage and reporter models: on HTTP 429, 500, 502, 503 wait for the server's retry delay ("retryDelay": "35s" or "retry in 35.9s", plus 2 seconds; without one 20 s, 40 s, 60 s) and try again, at most 5 times, never waiting more than 90 seconds at once. Log one short line per wait: agent `system`, "model busy, waiting 37s (try 2 of 5)". Use what Omega offers for this if chatCompletionsModel has an option for retries or a custom fetch; look at node_modules/@future-agi/omega-core for it. Test it with an injected fetch and sleep.
2. crew.mjs puts JSON.stringify(res) into the error. The log and report got 20,000 characters for one failure. Use only the failing step id and the first 200 characters of its error, on one line.
3. If the reporter still fails after all tries, the package was already handled. Do not fail the cycle: log it and use the inspector's result as the note.
4. night.mjs: a checkpoint with phase "failed" has an empty nextNodeIds, so the log said "picked up again from step scout (1 of 5)" although it continued at triage. Take the first step that is not in completedNodeIds.
5. report.mjs: one line per event, at most 200 characters.
6. Add a test for each point.
