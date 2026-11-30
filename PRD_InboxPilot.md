# YourInboxPilot

**Codex Community Hackathon · MVP revision · 28 November 2026**

## Product hypothesis

Students and working professionals who juggle school, work and personal commitments can miss reply deadlines and appointments because the evidence is scattered across unrelated email threads. The fictional demo user, Malik Morgan, is a Berlin student applying for part-time work while managing recurring bills and appointments. The workflow is validated against synthetic scenarios. Real-user demand, time savings and willingness to install remain unverified.

**Promise.** Find what needs attention, check the source and take the next step from one morning review. Gmail already offers summaries, draft replies and suggested to-dos. The demo tests whether combining dated obligations, conflict-aware calendar review and a source-linked audio briefing makes morning triage easier. A future comparison should use the same timed task with an inbox filter and the user's current email assistant. [Gmail AI Inbox](https://support.google.com/mail/answer/16845247) · [Gemini in Gmail](https://support.google.com/mail/answer/14355636)

## Autonomous product review

| Decision | Options and challenge | Recommendation |
| --- | --- | --- |
| Audience | General inbox management is broad. Work email alone loses the cross-domain problem. | Focus on students and professionals who manage multiple kinds of dated obligations in one inbox. Demo with one persona. |
| Differentiation | Summaries and replies already exist. Filters cheaply catch familiar senders. | Demonstrate obligations across unfamiliar senders, with source evidence and one clear next action. Measure against a simple priority heuristic on labeled mail. |
| Mobile | An email extension puts actions closer to the inbox. A standalone app adds friction. | Use one Expo app with Android, iOS and browser preview. Test the short mobile morning ritual before investing in distribution or an extension. |
| Prioritization | Binary flags are cheap but conflate immediate deadlines and follow-ups. A numeric confidence score looks more authoritative than it is. | Use five plain labels, an exact source excerpt, explicit date facts and a complete inbox. Compare fixture baseline and live decisions when credentials are available. |
| Calendar | A date list is cheap and sufficient for renewal deadlines. OAuth introduces consent, verification and live-demo risk. | Provide an editable interview preview and a clearly labeled simulated calendar with overlap checks and idempotent confirmation. Keep deadlines as obligations. |
| Assistant | Open chat increases cost and broadens failure cases. Static templates suffice for fixture rehearsal. | Offer editable replies for safe, important mail requesting a response, with three bounded AI improvements. Preserve the scripted interview and renewal choices and allow a manual Gmail handoff. |
| Voice | Microphone input and conversational audio require more permissions and have no validated job here. Synthesizing the entire briefing for every change repeats work. | Use a calm, professional narrator with reusable contextual lines and personalized details. Bundle the synthetic briefings for rehearsal and offer opt-in OpenAI Realtime synthesis for uncached details. |
| Moderation | Harm classification cannot determine importance or whether a link is phishing. Overblocking can hide real obligations. | Keep source mail visible. Route flagged content out of drafts and spoken briefings. Mark suspicious emails separately and keep email content inert. |
| Demo | A live-only setup makes access and latency the critical path. A recording alone lacks interaction. | Build all three journeys on a deterministic inbox. Add independently selectable live analysis, draft and audio operations with clear source labels. |
| Budget | The meaning of the 50% allocation is unspecified. Per-message requests add overhead and can repeat work. | Use zero calls by default, reuse saved work, bound each request, reserve estimated cost before requests and enforce a small persistent local cap in live mode. |
| Gmail access | Demo authentication adds risk. Gmail’s draft scope also grants permission to send and needs additional consent. | Keep Demo credential-free. Implement read-only OAuth for Gmail and Combined, and hand replies off through the clipboard and Gmail. |
| Processing | Full polling repeats work. Push synchronization needs a public webhook and ongoing operational support. Audience messages can land in Spam. | Open the fixture inbox immediately. For Gmail, check bounded Inbox and Spam windows, load new bodies and run analysis explicitly. Offer live arrival polling while the Inbox is open. Cache per message and render completed batches immediately. |
| Architecture | A client-side key exposes credentials. A multi-user token store and identity system add distribution work. | Use Expo and a small single-user Node backend. Source credentials from the backend environment and keep Gmail data in session memory. Ship a locally buildable Android demo. |

## Feature audit

Scores run from 1 to 5. Higher means more value, feasibility, demo impact or differentiation, and also more effort, API cost or dependency risk. Cost scores reflect the original proposed scope.

| Original feature | Value | Feas. | Effort | Cost | Demo | Diff. | Risk | Decision | What removal would cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Fixture inbox, threads, filters, original text | 5 | 5 | 2 | 1 | 5 | 2 | 1 | KEEP | Credible and inspectable demo |
| Gmail OAuth, connect/disconnect, read, refresh and revoke | 4 | 4 | 3 | 1 | 3 | 1 | 4 | SIMPLIFY | Personal email and a way to compare demo and real workloads |
| Incremental provider synchronization | 4 | 4 | 3 | 1 | 3 | 2 | 3 | SIMPLIFY | Fresh mail without re-reading or re-analyzing the entire inbox |
| Classification, rationale, summary, next action | 5 | 4 | 3 | 2 | 5 | 3 | 3 | KEEP | Core focus queue and accountability |
| Confidence number and automatic threshold | 2 | 4 | 2 | 2 | 2 | 1 | 3 | REMOVE | A rough routing signal, covered by Needs review |
| Manual priority override and review state | 4 | 5 | 2 | 1 | 3 | 2 | 1 | SIMPLIFY | Recovery from a wrong ranking, so keep task resolution and All mail |
| Deadline, event extraction and source evidence | 5 | 4 | 3 | 2 | 5 | 3 | 3 | KEEP | A next step grounded in the original request |
| Calendar edit, cancel, confirm and deduplication | 5 | 5 | 3 | 1 | 5 | 3 | 2 | SIMPLIFY | Actionability, retained in simulated calendar |
| Live Calendar writes and provider conflict lookup | 3 | 3 | 4 | 1 | 3 | 2 | 5 | DEFER | Personal calendar convenience |
| Guided multi-turn chat with tone and rewrite controls | 4 | 4 | 4 | 3 | 4 | 1 | 3 | SIMPLIFY | Useful reply assistance, retained as edit, copy and three bounded improvements |
| Send email or save provider drafts | 2 | 3 | 4 | 1 | 2 | 1 | 5 | DEFER | One fewer copy-and-paste step |
| Inbound and generated text moderation | 4 | 5 | 2 | 1 | 4 | 2 | 2 | KEEP | Safe routing and an auditable demo of harmful-content handling |
| Spoken recap, transcript, source links, replay | 4 | 4 | 3 | 4 | 5 | 3 | 3 | KEEP | Hands-free review and a key demo moment |
| Contextual voice templates and form of address | 4 | 4 | 3 | 2 | 5 | 3 | 2 | KEEP | A recognizable briefing style and cheaper repeated synthesis |
| Longer recap range and background playback | 2 | 4 | 3 | 3 | 1 | 1 | 3 | DEFER | Flexibility for sparse or older inboxes |
| Recorded voice instruction and transcription | 2 | 3 | 4 | 3 | 2 | 1 | 4 | DEFER | Dictation convenience |
| Onboarding, timezone, home and settings dashboards | 3 | 5 | 3 | 1 | 3 | 1 | 2 | SIMPLIFY | Fine-grained controls, replaced by clear modes and a fixed Vienna timezone |
| VIP senders, preferred tone and feedback | 3 | 4 | 3 | 2 | 1 | 2 | 2 | DEFER | Personalized prioritization |
| Outlook, widgets, push, scheduled recaps and automation | 2 | 2 | 5 | 4 | 1 | 1 | 5 | DEFER | Broader reach and unattended reminders |
| Caches, budget, errors and input validation | 5 | 4 | 3 | 1 | 4 | 2 | 2 | KEEP | Predictable cost and repeatable demonstration |
| Account identity, encrypted OAuth tokens, user data retention | 2 | 3 | 4 | 1 | 1 | 1 | 5 | DEFER | Operational controls for real personal data |
| Dark mode and standalone visual polish features | 1 | 4 | 3 | 1 | 2 | 1 | 1 | DEFER | Theme choice |
| Android installable preview | 4 | 4 | 2 | 1 | 4 | 1 | 2 | KEEP | A phone demo independent of the PC's Metro server |

## MVP and acceptance criteria

- Seed 30 fictional messages at a fixed Vienna demo time, with original bodies, sender addresses, thread IDs and separate expected classifications. Cover recruiting, exams, subscriptions, insurance, bills, appointments, travel, personal plans, bulk email and safety cases.
- Interview. Surface the important invitation and exact quoted slot. Preview December 1 at 14:00 CET, flag the existing overlap, allow a deliberate confirmation, and create exactly one simulated event. The Calendar tab uses a navigable month grid and daily agenda. It connects both events in red and labels the overlap window. Cancel changes nothing. Edit and copy a professional draft without sending.
- Renewal. Surface the approaching opt-out deadline separately from renewal, show the price and terms, allow a keep or cancel choice, and record that choice. Provide an editable cancellation draft where needed. Copying a draft leaves the obligation visible until Malik marks it handled.
- Today and inbox. Use concise source facts for why a message surfaced, with a Priority guide next to the greeting. Combine category filters with any-match logic and show each matching message once. Deadlines first shows upcoming deadlines, then overdue deadlines, then the grouped inbox. Show minute-level countdowns next to priority badges. Newest orders visible results by arrival time, with the latest first. Use the demo clock for synthetic mail and the real clock for Gmail. Distinguish offer expiry, contract cancellation and renewal dates. Keep existing date groups and provide manual resolution and reopening. Mail older than seven days with no known action can be marked likely resolved and remains searchable.
- Calendar. Open on today’s Vienna date and provide a Today control. Show appointments before that date in light green. Seed past campus appointments and late-December student plans. Use one overview for both sides of a conflict. Show the title, time, known description and participants, source email and overlapping event. Proposed times can be accepted locally or dismissed. Offer alternate-time drafts only when the original email explicitly offers flexibility. Point fixed transport bookings and exams to the provider’s rebooking or attendance policy. Keep the original appointment intact.
- Sources. Opening the app shows only the 30 synthetic messages. When Gmail is connected, Gmail Mode shows provider email and Combined Mode labels both sources. Demo stays usable while OAuth is unavailable. Disconnect removes Gmail data from the current session.
- Decisions and progress. Responses returns priority, rationale, summary, deadline, possible event, response requirement and next action. Date proposals require grounded source evidence. Manual analysis shows the processed count and makes completed messages actionable before the end. Repeat runs reuse cached per-message decisions.
- Drafts. Responses drafts a moderated reply for a safe urgent or important message requesting a response. Show reply actions below the original email. Local editing, copy and three bounded improvements stay available. The interview, gym cancellation and insurance messages offer offline starter drafts. Generate Jules’s dinner replies on demand and discard their text on close, with no app or server draft cache. The user can open Gmail and paste manually.
- Briefing. Summarize up to three recent priority emails and calendar events for today and the next two Vienna dates. Include older priority emails with an imminent dated obligation when useful. Label proposed events and link back to their calendar entries. Provide a silent view and on-demand Marin audio. Keep the bundled email samples available offline. Default to “Sir” and exclude safety-held messages from generated briefings.
- Voice templates. Ship reusable Marin recordings for greeting, job application, interview, membership, payment, deadline, conflict and closing lines. Gmail and Combined narrate up to three safe open priority emails selected from the active inbox, with source links and a transcript. Demo can generate the same personalized format after live analysis. Index recordings by text, model and voice and synthesize up to one uncached detail clip per email. Replay makes zero audio API calls.
- Quality. Fixture decisions must match the labeled baseline. Report live exact agreement and urgent/important recall independently when a live run is available. Use 80% exact agreement and 85% urgent/important recall as evaluation targets.
- Safety. Show an inappropriate message in All mail with a safety explanation and withhold its drafting and recap actions. Treat a phishing-like request as a separate caution. Ignore instructions embedded in email content. Real sends and real calendar writes are outside MVP scope.
- Cost. Reopening or replaying cached results causes zero new paid calls. Exhausted local budget leaves the fixture demo and cached operations available.
- Settings. Group Inbox Mode, Account and Gmail, AI and Server Connection, Voice and Audio, and Data and API Usage. Test the form independently of saving it. Restore the server URL from browser storage and keep access codes session-scoped. Escape, backdrop clicks and the native back button leave the dialog open. X closes it.

## Architecture and integrations

- **Runtime.** Expo and React Native for iOS, Android and web preview. A bundled fixture inbox and prerecorded synthetic speech provide a self-contained demo. Local persistence holds simulated actions.
- **Optional live runtime.** A Node server holds the user's OpenAI key, validates outputs, persists fixture caches and tracks estimated spend. It binds to loopback by default. Mobile clients reach their backend over USB-forwarded loopback or HTTPS with an access code.
- **AI decisions and drafts.** Use Responses Structured Outputs with `gpt-6-luna` to return priorities, reasons, summaries, exact date evidence, reply requirements and next actions. The service validates dates and exact quotes before showing calendar proposals. [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) · [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)
- **Moderation.** Batch inbound screening with `omni-moderation-latest`, and check generated drafts and the spoken script. The endpoint is free. Treat an unavailable check as a live failure and retain fixture functionality. [Moderation](https://developers.openai.com/api/docs/guides/moderation)
- **Audio.** Index full WAVs, reusable PCM lines and dynamically generated clips by original text, voice, language, location, category, generation status and content hash. Reuse an exact complete recording or matching segments before using `gpt-realtime-2.1-mini`. Keep each personalized update in one clip. Moderate live source text and scripts, verify the spoken transcript and cache the assembled WAV and transcript together. [Realtime audio](https://developers.openai.com/api/docs/guides/realtime-conversations) · [Text-to-speech migration](https://developers.openai.com/api/docs/guides/text-to-speech)
- **Gmail sync.** Use Google OAuth authorization code with PKCE and the restricted `gmail.readonly` scope. Check up to 50 recent Inbox IDs and 20 recent Spam IDs, excluding Trash, and fetch new bodies in batches. Reflect folder changes without refetching message bodies. Hold tokens, provider contents, decisions and derived audio in memory. Each new session starts with an empty Gmail cache. [Google OAuth web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server) · [Gmail message listing](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)
- **Plugins and integrations.** Codex plugins are optional development aids. Demo runs entirely in the app. Gmail modes use Google OAuth and Gmail at runtime. Live analysis, drafts and audio use OpenAI at runtime. Calendar actions use an in-app simulation.
- **Android.** Use a standalone Expo arm64 internal build. Package bundled fixture audio and allow local HTTP only for loopback and the Android emulator host. Provide credentials to the backend outside the app bundle. [Expo APK build guide](https://docs.expo.dev/build-reference/apk/)

### Token budget

The 50% allocation has no confirmed dollar equivalent. Default fixture consumption is $0. Live mode defaults to a configurable $0.25 local cap. Batch up to six inputs per Responses request and use two concurrent workers. The live benchmark cut latency by 40–48% with no failed batches and similar cost. The largest 50-message run took 28.58 seconds and cost about $0.00466. Full measurements are in the [README](README.md). Limit generated text, make one request per uncached draft action and limit assembled voice clips to 65 seconds. The server reserves upper-bound estimates before paid work, reconciles completed usage and retains uncertain reservations. The ledger estimates spend for one running demo server. Standard Luna prices used for estimates are $0.10 per million input tokens and $0.50 per million output tokens. Realtime-mini uses $0.60 per million text input tokens and $20.00 per million audio output tokens. [OpenAI pricing](https://developers.openai.com/api/docs/pricing) · [Realtime-mini pricing](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini)

### Classification audit

| Cached mismatch | Finding and disposition |
| --- | --- |
| Northstar interview | The reply was due 51 hours after the demo clock. Use the grounded timestamp for the 48-hour urgency boundary. |
| Threatening message | The safety result was held. Route it to Needs review in both the label and the interface. |
| The Design Ledger newsletter | The response described an informational newsletter. Apply Low priority to known bulk mail without an individual obligation. |
| City Arts bulletin | Volunteer sign-ups were optional. Apply the same bulk-mail rule. |
| Juno Guesthouse | The model treated an upcoming prepaid stay as important. The label treats it as informational. The distinction is stated in the revised prompt and the existing result is retained. |

Replayed all 30 saved responses with 29 exact matches and all 11 urgent or important items recovered. The replay made zero provider calls. Keep the two-worker pipeline, per-message cache, partial analysis results and manual refresh. Gmail imports new message IDs and the decision cache keys on message contents. Budget and performance measurements remain from the original live run.

### Laptop live demo

- Use a separate Gmail test account for audience submissions. After consent, show the real Gmail inbox and allow the operator to reveal its address for the audience.
- Manual refresh and optional live arrivals check Inbox and Spam in Gmail and Combined Mode. Live arrivals runs only while the Inbox is open and idle. The Spam filter shows mail with a Gmail Spam label or a reversible local Spam tag. Adding the local tag is an app-only action. Fetching or displaying incoming mail makes zero OpenAI calls.
- Analyze selected sends only the mail the operator selected. Combined Mode supports selecting synthetic and Gmail messages together. Combined Mode’s bulk analysis covers demo and Gmail Inbox messages. Gmail Spam requires selection before analysis. Reuse decisions for previously analyzed messages. Keep reply, calendar and briefing workflows available from the resulting decisions.
- The laptop is the presentation target. The [README](README.md#laptop-demo-with-audience-email) covers setup, the live arrival walkthrough, and sign-in recovery.

## Implementation plan

1. Establish the synthetic inbox, expected labels and fixture-only interview flow. Verify decision, overlap, cancel, confirmation, draft and duplicate behavior.
2. Implement the gym decision, safety routing and briefing. Prepare the static voice bank, compile the fixture briefings and verify the three journeys on a phone-sized web viewport.
3. Implement optional OpenAI Responses, Moderation and Realtime adapters. Warm the static OpenAI voice cache separately from per-briefing synthesis. Test contracts, validation, caches and budget with injected transport. Run a real provider check when a credential is available.
4. Expose partial decisions in the app and benchmark the live pipeline with 10, 25 and 50 synthetic messages. Verify cache reuse and use measured latency to choose concurrency.
5. Exercise Gmail consent, incremental refresh, three source modes, reply handoff and private session cleanup with a mock Google provider. Verify real sign-in separately with a configured OAuth test account.
6. Run TypeScript and phone-sized scenario tests, export native bundles and build the Android APK. Rehearse the offline demo on a physical Android handset before presentation.
7. Deliver deadline and resolution updates, shared calendar overviews, the settings redesign and the reusable audio index. Rebuild the signed APK and check its secrets and offline recordings.
8. Redesign the Inbox for laptop presentation with a filter sidebar, separate ordering controls, grouped message rows with previews, and a dedicated Gmail sync card. Stack the controls on phones. Keep search, date groups, source tags, and selected-message analysis available in the new layout.
