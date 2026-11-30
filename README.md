# YourInboxPilot

YourInboxPilot is a Codex Community Event project for reviewing a morning inbox on web, iOS, and Android. It highlights priority mail and deadlines, previews calendar conflicts, prepares editable replies, and provides a spoken briefing. Demo Mode follows Malik Morgan, a fictional Berlin student, through 30 synthetic emails and a simulated calendar. It runs without a backend, credentials, or paid requests.

## Run the demo

Use Node.js 22.18+ on the Node 22 line, Node.js 24.3+ on the Node 24 line, or Node.js 26 and later. Run these commands from the repository root.

```sh
npm ci
npm run web
```

Open the URL Expo prints, typically `http://localhost:8081`. For a phone preview, run `npm start` and scan the QR code with an Expo Go installation compatible with SDK 58 on the same network. [Expo Go compatibility](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)

### Demo walkthrough

1. **Interview.** In **Inbox**, open Northstar’s interview invitation and review **Why this surfaced**. Choose **Preview calendar event** to see the December 1 overlap with the capstone rehearsal. Review both events, then accept the original time into the simulated calendar or prepare a rescheduling draft. You can revisit the conflict in **Calendar** after saving.
2. **Renewal.** Open **Deadlines** and select Motion Gym. The €39.90 monthly renewal is on December 3, and the cancellation deadline is November 29 at 18:00 Vienna time. Choose **Plan to cancel**, edit and copy the draft, then select **Mark as handled** when the obligation is resolved.
3. **Briefing.** In **Today**, open **View Briefing** for the current recap. It shows up to three eligible priority emails and the calendar for today and the next two Vienna dates, including labeled proposals. Choose **Play email sample** for the bundled Marin recording. Change the greeting under **Settings → Voice and Audio**.
4. **Safety review.** Open **To review** and select **A message about yesterday**. You can inspect the original. The safety hold pauses drafting and keeps the message out of audio.

Demo time starts at 09:00 Vienna time on November 28, 2026 and advances while the app is open. The fixture calendar includes the Codex Community Event that day. Calendar changes, saved demo drafts, renewal choices, and greeting preferences persist locally. The dinner draft lasts until you close the message. Use a fresh browser profile to restart the walkthrough from a clean state.

In **Inbox**, search by sender, subject, or message text. Combine **Urgent**, **Important**, **Deadlines**, **Needs review**, and **Spam** to show messages that match any selected category. **Deadlines first** lists upcoming and overdue deadlines before the date groups. **Newest** sorts by arrival time. Use the **Priority guide** on **Today** to see what each label means.

## Connect the optional backend

Copy [`.env.example`](.env.example) to `.env.local` and fill in the credentials for the features you plan to use. Keep provider credentials on the Node backend. Start it in a separate terminal.

```sh
npm run server
```

In **Settings → AI and Server Connection**, enter `http://127.0.0.1:8787`, then select **Test Connection** and **Save Configuration**. The test reports whether the backend is reachable and has an OpenAI key configured without making an OpenAI request. The browser remembers the backend URL, and access codes are kept in memory.

The Android emulator uses `http://10.0.2.2:8787`. On a USB-connected Android device, run `adb reverse tcp:8787 tcp:8787` and use `http://127.0.0.1:8787`. The app requires HTTPS for remote backend URLs. When binding the backend outside loopback, set `INBOXPILOT_ACCESS_CODE` to at least 12 characters and enter it in Settings. For a remote web preview, set `INBOXPILOT_WEB_ORIGIN` to the browser’s exact origin.

### OpenAI analysis, drafts, and audio

Set `OPENAI_API_KEY` for live analysis. The backend uses `gpt-6-luna` for structured decisions and drafts, `omni-moderation-latest` for safety checks, and `gpt-realtime-2.1-mini` with the Marin voice for audio. The local estimated spend cap defaults to $0.25 and can be set with `AI_BUDGET_USD`. The ledger and the demo cache live under the ignored `.inboxpilot/` directory.

- In Demo Mode, choose **Run OpenAI analysis** under **Settings → Data and API Usage**. Decisions are available as batches finish and can be compared with the fixture labels. **Use fixture decisions** restores the built-in results.
- Open a safe message that calls for a reply to generate, improve, edit, or copy a draft. Selected demo messages also include offline starter drafts. To send a reply, paste it into your email client and send it there.
- Under **View Briefing**, select **Generate with OpenAI** to narrate the current recap. **Refresh briefing audio** generates one segment afresh and reuses available clips. Playback and reset use the audio already available to the app.

### Laptop demo with audience email

1. Enable the Gmail API in a Google Cloud project and set up consent for a dedicated demo account. For a new project owned by that account, use **Personal** mode. For an existing **External** project in **Testing**, add the demo account as a test user. Create a **Web application** OAuth client and register `http://127.0.0.1:8787/gmail/callback` exactly as an authorized redirect URI. [Google Auth Platform audience settings](https://support.google.com/cloud/answer/15549945) · [Google OAuth client setup](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and restart the backend. Optionally set `GOOGLE_ACCOUNT_EMAIL` to suggest the demo address and restrict sign-in to it. Open the browser preview, save the backend connection, then select **Settings → Account and Gmail → Connect Gmail → Continue with Google**. Return to the app after approving access.
3. Open **Inbox → Newest**, choose **Show linked email**, and turn on **Watch live arrivals**. Have someone send a test message to the displayed address. The app checks about every eight seconds while the inbox is open and idle. **Refresh Gmail** checks immediately. Both actions fetch mail from Gmail.
4. Select the incoming message’s checkbox and choose **Analyze selected** to send the selected mail to OpenAI. A scheduling request with an explicit date, time, and timezone can demonstrate source facts, a calendar proposal, and an editable reply. Use **Copy draft** and **Open Gmail** to finish the reply in Gmail.

Switch sources under **Settings → Inbox Mode**. **Gmail Mode** shows up to 50 recent Inbox messages and 20 recent Spam messages. **Combined Mode** adds the synthetic inbox and labels both sources. **Analyze selected** can include messages from either source. In Combined Mode, **Analyze inbox with OpenAI** covers the demo inbox and Gmail Inbox. Imported Gmail Spam requires explicit selection for analysis.

Gmail access uses the read-only scope. **Mark as spam** applies an app-local tag. Calendar changes stay in the app’s simulated calendar. Imports show plain text or a Gmail snippet and omit attachments and Trash. Gmail session data stays in app and backend memory. **Disconnect Gmail** clears the session and attempts to revoke the token. Use **Check Gmail** to resume while the backend is running. After a restart, reconnect through Google. [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)

## Verify and build

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:ui
npm run export:web
npm run export:native
```

The Node and browser suites use mocked providers and cover the offline walkthrough, Gmail consent and live arrivals, selected-message analysis, draft editing, audio, and the local spend cap. On Windows, set `$env:INBOXPILOT_TEST_BROWSER = 'msedge'` to use an installed Edge browser for the Playwright suite.

### Android APK

The `preview` profile in [`eas.json`](eas.json) is configured for an internal APK. The local Windows script stages source and bundled audio, then builds an arm64 APK at `.inboxpilot/inboxpilot-demo.apk`. It uses JDK 21, Android SDK Platform 37, Build Tools 37.0.0 and 36.0.0, NDK 27.1.12297006, and CMake 3.31.6. [Expo APK build guide](https://docs.expo.dev/build-reference/apk/)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android-apk.ps1
adb install -r .inboxpilot/inboxpilot-demo.apk
```

### Repository layout

| Path | Contents |
| --- | --- |
| `src/` | Expo screens, demo fixture data, and shared inbox, calendar, and briefing rules |
| `server/` | Optional Node backend for Gmail OAuth, analysis, drafts, audio, caching, and budget tracking |
| `assets/` | Four bundled briefing recordings, reusable Marin voice clips, and the [audio index](assets/marin-audio-index.json) |
| `tests/` | Node scenario and service tests and Playwright browser tests |

To regenerate the bundled audio index without synthesis, run `node scripts/package-marin-voice.mjs --index-only`.

## Recorded decision benchmark

These hackathon runs used cold synthetic inboxes and batches of up to six emails. Costs are estimated from token usage for each run.

| Emails | One worker | Two workers | Estimated cost with two workers |
| ---: | ---: | ---: | ---: |
| 10 | 15.13 s | 9.09 s | $0.001128 |
| 25 | 29.06 s | 15.02 s | $0.002457 |
| 50 | 52.92 s | 28.58 s | $0.004657 |

The app uses two workers and retains completed results when a batch fails. The original live fixture run matched 25 of 30 priority labels. Replaying those cached responses with updated deadline, safety, and bulk-mail rules matched 29 of 30. Both surfaced all 11 urgent or important emails in the fixture set.

To repeat the paid benchmark, stop the backend first to avoid sharing its usage ledger, then run `node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/benchmark-inbox.mjs`. The [project PRD](PRD_InboxPilot.md) records the product scope, acceptance criteria, and classification audit.
