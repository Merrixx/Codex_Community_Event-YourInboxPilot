import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good morning, Malik.' })).toBeVisible();
});

async function connectDraftServer(page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('textbox', { name: 'Server URL' }).fill(new URL(page.url()).origin);
  await page.getByRole('button', { name: 'Save Configuration' }).click();
  await expect(page.getByText('Server URL saved in this browser.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
}

test('the header and browser tab show the YourInboxPilot name', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'YourInboxPilot home' }).getByText('YourInboxPilot', { exact: true })).toBeVisible();
  await expect(page).toHaveTitle('YourInboxPilot');
});

test('A: review and acknowledge overlap, save one event, then edit and copy the reply', async ({ page }) => {
  await page.getByRole('button', { name: 'Interview invitation · Product Intern' }).click();
  await expect(page.getByText('Calendar conflict', { exact: true })).toBeVisible();
  await expect(page.getByText('Capstone rehearsal · Tue 1 Dec, 14:00–14:15')).toBeVisible();
  await page.getByRole('button', { name: 'Preview calendar event' }).click();
  await expect(page.getByText('Calendar conflict', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept proposed time' })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to email' }).click();
  await page.getByRole('button', { name: 'Preview calendar event' }).click();
  await page.getByRole('button', { name: 'Adjust proposed time' }).click();
  await page.getByRole('textbox', { name: 'Event title' }).fill('Interview with Northstar');
  await page.getByRole('checkbox', { name: 'I’ve reviewed the overlap' }).click();
  await page.getByRole('button', { name: 'Accept proposed time' }).click();
  await expect(page.getByText('Event confirmed in the simulated calendar.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview calendar event' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Draft a confirmation' }).click();
  const draft = page.getByRole('textbox', { name: 'Editable draft' });
  await expect(draft).toHaveValue(/Product Intern/);
  await draft.fill('Hi Maya, thank you for the invitation. I can attend at 14:00. — Malik');
  await page.getByRole('button', { name: 'Copy draft' }).click();
  await expect(page.getByText('Draft copied. No email was sent.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('I can attend');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await page.getByRole('button', { name: /^Next conflict/ }).click();
  await expect(page.getByText('Interview with Northstar', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Interview with Northstar.*Confirmed in demo/ })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await page.getByRole('button', { name: /^Next conflict/ }).click();
  await expect(page.getByText('Interview with Northstar', { exact: true })).toHaveCount(1);
});

test('both conflict events use the same overview and external time changes become drafts', async ({ page }) => {
  await page.getByRole('button', { name: /3 calendar conflicts/i }).click();
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toBeVisible();
  await expect(page.getByText('Overlap · Tue 1 Dec, 14:00–14:15 · Vienna')).toBeVisible();
  await page.getByRole('button', { name: /Capstone rehearsal.*On calendar/ }).click();
  await expect(page.getByRole('dialog').getByText('Organizer · Samira Ortiz')).toBeVisible();
  await expect(page.getByText('Confirmed · Simulated calendar')).toBeVisible();
  await page.getByRole('button', { name: 'Draft cancellation reply' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable event reply' })).toHaveValue(/cancel my attendance/);
  await page.getByRole('button', { name: 'Review Northstar Studio interview' }).click();
  await expect(page.getByText('Proposed · Simulated calendar')).toBeVisible();
  await expect(page.getByText('Organizer · Maya Chen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept proposed time' })).toBeDisabled();
  await page.getByRole('button', { name: 'Adjust proposed time' }).click();
  await page.getByRole('textbox', { name: 'Starts' }).fill('2026-12-01 14:15');
  await expect(page.getByText('Calendar conflict', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Accept proposed time' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Draft request for this time' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable event reply' })).toHaveValue(/14:15/);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toBeVisible();
  await page.getByRole('button', { name: /Northstar Studio interview.*Suggested from email/ }).click();
  await page.getByRole('button', { name: 'Dismiss proposal' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Northstar Studio interview.*Suggested from email/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Restore Northstar Studio interview' })).toBeVisible();
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Interview invitation · Product Intern' }).click();
  await expect(page.getByRole('button', { name: 'Restore proposal' })).toBeVisible();
});

test('a train booking stays on its published schedule', async ({ page }) => {
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /Saturday,? 5 December 2026, 2 events, 1 conflict/ }).click();
  await page.getByRole('button', { name: /Train to Hamburg.*Suggested from email/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/carrier’s rebooking options/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add to simulated calendar' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: /adjust proposed|draft alternative|cancellation reply/i })).toHaveCount(0);
});

test('Calendar month navigation and day selection show the right agenda', async ({ page }) => {
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'November 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Saturday,? 28 November$/ })).toBeVisible();
  const firstOfMonth = page.getByRole('button', { name: /Sunday,? 1 November 2026, 1 event/ });
  await firstOfMonth.click();
  await expect(page.getByRole('button', { name: /Library reading session.*Past event/ })).toBeVisible();
  const past = page.getByRole('button', { name: /Monday,? 23 November 2026, 1 event/ });
  await expect(past).toHaveCSS('background-color', 'rgb(237, 246, 233)');
  await past.click();
  await expect(page.getByRole('button', { name: /Design methods seminar.*Past event/ })).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByText('SIMULATED · VIENNA', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Codex Community Event.*09:30–18:30/ }).click();
  await expect(page.getByRole('dialog').getByText('Starts · Sat 28 Nov, 09:30 · Vienna')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Ends · Sat 28 Nov, 18:30 · Vienna')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /Campus film screening.*18:30–20:15/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  const conflictDay = page.getByRole('button', { name: /Tuesday,? 1 December 2026, 2 events, 1 conflict/ });
  await expect(conflictDay.getByText('14:00', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Wednesday,? 2 December 2026, 1 event/ }).click();
  await expect(page.getByRole('heading', { name: /^Wednesday,? 2 December$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Dental check-up.*08:30–09:00/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toHaveCount(0);
  await page.getByRole('button', { name: /Tuesday,? 8 December 2026, 2 events, 1 conflict/ }).click();
  await expect(page.getByText('Overlap · Tue 8 Dec, 16:00–16:30 · Vienna')).toBeVisible();
  await page.getByRole('button', { name: /User research workshop.*On calendar/ }).click();
  await expect(page.getByRole('dialog').getByText('Organizer · Dr. Nele Vogt')).toBeVisible();
  await page.getByRole('button', { name: 'Review Apartment maintenance visit' }).click();
  await expect(page.getByRole('dialog').getByText('Confirmed · Simulated calendar')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Be home to let the technician in for the radiator inspection.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /Wednesday,? 16 December 2026, 1 event$/ }).click();
  await expect(page.getByRole('button', { name: /Capstone showcase.*14:00–15:30/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible();
  await expect(page.getByText('No events on this day.')).toBeVisible();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar conflicts' })).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'November 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Saturday,? 28 November$/ })).toBeVisible();
});

test('Today opens separate Urgent and Deadlines views with visible, sorted due dates', async ({ page }) => {
  await page.getByRole('button', { name: '4 Urgent' }).click();
  await expect(page.getByRole('heading', { name: 'Urgent', exact: true })).toBeVisible();
  await expect(page.getByText('4 urgent messages')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your membership renews next week', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Interview invitation · Product Intern' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('button', { name: '7 Deadlines' }).click();
  await expect(page.getByRole('heading', { name: 'Deadlines', exact: true })).toBeVisible();
  await expect(page.getByText('7 open deadlines')).toBeVisible();
  await expect(page.getByText(/^Due /)).toHaveText([
    'Due Sat 28 Nov, 17:00 · Vienna',
    'Due Sun 29 Nov, 20:00 · Vienna',
    'Due Mon 30 Nov, 09:00 · Vienna',
    'Due Mon 30 Nov, 12:00 · Vienna',
    'Due Fri 4 Dec, 18:00 · Vienna',
    'Due Mon 7 Dec, 17:00 · Vienna',
  ]);
  await expect(page.getByText('Cancellation deadline · Sun 29 Nov, 18:00 · Vienna')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Statistics exam room confirmed' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Your membership renews next week', exact: true }).click();
  await page.getByRole('button', { name: 'Mark as handled' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('6 open deadlines')).toBeVisible();
  await page.getByRole('tab', { name: 'Today' }).click();
  await expect(page.getByRole('button', { name: '6 Deadlines' })).toBeVisible();
  await expect(page.getByRole('button', { name: '3 Urgent' })).toBeVisible();
});

test('the Today priority guide explains email labels', async ({ page }) => {
  await page.getByRole('button', { name: 'Priority guide' }).click();
  const guide = page.getByRole('dialog');
  for (const label of ['Urgent', 'Important', 'Needs review', 'Normal', 'Low priority', 'Deadlines', 'Not analyzed', 'Spam']) {
    await expect(guide.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(guide.getByText(/within 48 hours/)).toBeVisible();
  await expect(guide.getByText(/Today counts these under To review/)).toBeVisible();
  await guide.getByRole('button', { name: 'Close' }).click();
  await expect(guide).toHaveCount(0);
});

test('Inbox combines category filters without duplicates and keeps Newest independent', async ({ page }) => {
  await page.getByRole('button', { name: '4 Urgent' }).click();
  const urgent = page.getByRole('checkbox', { name: 'Urgent', exact: true });
  const deadlines = page.getByRole('checkbox', { name: 'Deadlines', exact: true });
  await expect(urgent).toBeChecked();
  await deadlines.click();
  await expect(urgent).toBeChecked();
  await expect(deadlines).toBeChecked();
  await expect(page.getByText('7 messages', { exact: true })).toBeVisible();
  await expect(page.getByText('Matches any selected filter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your membership renews next week', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Interview invitation · Product Intern', exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Important', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Statistics exam room confirmed', exact: true })).toBeVisible();
  const newest = page.getByRole('tab', { name: 'Newest' });
  await newest.click();
  await expect(page.getByRole('heading', { name: 'Upcoming deadlines' })).toHaveCount(0);
  await expect(deadlines).toBeChecked();
  await page.getByRole('button', { name: 'All mail', exact: true }).click();
  await expect(deadlines).not.toBeChecked();
  await expect(urgent).not.toBeChecked();
  await expect(newest).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('30 messages', { exact: true })).toBeVisible();
});

test('a deadline countdown advances and expires on the demo clock', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-28T08:00:00Z') });
  await page.reload();
  await page.getByRole('button', { name: '7 Deadlines' }).click();
  await expect(page.getByRole('timer')).toHaveCount(7);
  const membership = page.getByRole('button', { name: 'Your membership renews next week', exact: true });
  await expect(membership.getByRole('timer')).toHaveText('1d 9h 0m left');
  await expect(membership.getByText('Urgent', { exact: true })).toBeVisible();
  await membership.click();
  const timer = page.getByRole('dialog').getByRole('timer');
  await expect(timer).toHaveText('1d 9h 0m left');
  await page.clock.fastForward(2000);
  await expect(timer).toHaveText('1d 9h 0m left');
  await page.clock.fastForward(60_000);
  await expect(timer).toHaveText('1d 8h 59m left');
  await page.clock.fastForward(33 * 3600 * 1000 - 60_000);
  await expect(timer).toHaveText('Overdue · just now');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Overdue deadlines' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upcoming deadlines' })).toBeVisible();
});

test('Settings stays open on Escape and backdrop clicks and closes with the X', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Voice and Audio' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Prepare OpenAI voice' })).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Server URL' }).fill('http://127.0.0.1:8787');
  await page.keyboard.press('Escape');
  await page.mouse.click(4, 4);
  await expect(dialog.getByRole('textbox', { name: 'Server URL' })).toHaveValue('http://127.0.0.1:8787');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
});

test('Settings tests form credentials without saving and reports backend readiness', async ({ page }) => {
  await page.route('**/connection', async (route) => {
    if (route.request().headers().authorization !== 'Bearer sample-test-code') {
      await route.fulfill({ status: 401, json: { error: 'Invalid code' } });
      return;
    }
    await route.fulfill({ json: { configured: true, usage: { estimatedUsd: 0.078279, capUsd: 0.25, paidCalls: 66 } } });
  });
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Server URL' })).toHaveValue('http://127.0.0.1:8787');
  for (const name of ['Inbox Mode', 'Account and Gmail', 'AI and Server Connection', 'Voice and Audio', 'Data and API Usage']) {
    await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await dialog.getByRole('textbox', { name: 'Server URL' }).fill('http://remote.example');
  await dialog.getByRole('button', { name: 'Test Connection' }).click();
  await expect(dialog.getByText(/^Use HTTPS/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Server URL' }).fill(new URL(page.url()).origin);
  await dialog.getByRole('button', { name: 'Test Connection' }).click();
  await expect(dialog.getByText('The server access code is missing or incorrect.')).toBeVisible();
  await dialog.getByLabel('Server access code').fill('sample-test-code');
  await dialog.getByRole('button', { name: 'Test Connection' }).click();
  await expect(dialog.getByText('Connected · OpenAI ready')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Run OpenAI analysis' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Save Configuration' }).click();
  await expect(dialog.getByText('Server URL saved in this browser.')).toBeVisible();
  await expect(dialog.getByText(/\$0\.0783 USD of \$0\.25 USD/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Server URL' })).toHaveValue(new URL(page.url()).origin);
  await expect(dialog.getByLabel('Server access code')).toHaveValue('');
  await expect(dialog.getByRole('button', { name: 'Check Gmail' })).toBeEnabled();
});

test('B: distinguish renewal and opt-out, choose cancellation, and keep the obligation open after copying', async ({ page }) => {
  await page.getByRole('button', { name: 'Your membership renews next week', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Cancellation deadline · Tomorrow, 18:00', { exact: true })).toBeVisible();
  await expect(page.getByText('€39.90 / month · Renews December 3')).toBeVisible();
  await page.getByRole('button', { name: 'Keep membership' }).click();
  await expect(page.getByText('No reply needed. The membership renews automatically on December 3.')).toBeVisible();
  await page.getByRole('button', { name: 'Plan to cancel' }).click();
  await page.getByRole('button', { name: 'Prepare cancellation draft' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue(/MG-48216/);
  await page.getByRole('button', { name: 'Copy draft' }).click();
  await expect(page.getByRole('button', { name: 'Mark as handled' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as handled' }).click();
  await expect(page.getByRole('button', { name: 'Mark as open' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Your membership renews next week' })).toHaveCount(0);
});

test('the primary connected reply action generates a draft that stays editable on repeat', async ({ page }) => {
  const draftText = 'Hi Maya, thank you for the invitation. Tuesday at 14:00 CET works for me. Could you send the Meet link? — Malik';
  let count = 0;
  await page.route('**/draft', async (route) => {
    count++;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ action: 'interview-confirm' });
    await route.fulfill({ json: { draft: draftText, usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 } } });
  });
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Interview invitation · Product Intern' }).click();
  await page.getByRole('button', { name: 'Draft a confirmation' }).click();
  const draft = page.getByRole('textbox', { name: 'Editable draft' });
  await expect(draft).toHaveValue(draftText);
  await expect(page.getByText(/^OpenAI draft ·/)).toBeVisible();
  await draft.fill('Thanks, Maya. That time works for me. — Malik');
  await page.getByRole('button', { name: 'Draft a confirmation' }).click();
  await expect(draft).toHaveValue('Thanks, Maya. That time works for me. — Malik');
  expect(count).toBe(1);
});

test('Sunday dinner drafts with OpenAI below the original email and discards edits on close', async ({ page }) => {
  const generated = 'Hi Jules, thanks for inviting me. I’ll check my plans and let you know. — Malik';
  await page.route('**/draft', (route) => {
    expect(route.request().postDataJSON()).toEqual({ action: 'reply', messageId: 'dinner' });
    return route.fulfill({ json: { draft: generated, cached: false, usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 } } });
  });
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Sunday dinner · can you make it?' }).click();
  const dialog = page.getByRole('dialog');
  expect(await dialog.textContent()).toMatch(/Original email[\s\S]*We’re cooking[\s\S]*Draft a reply/);
  await dialog.getByRole('button', { name: 'Draft a reply' }).click();
  const draft = dialog.getByRole('textbox', { name: 'Editable draft' });
  await expect(draft).toHaveValue(generated);
  await draft.fill('Thanks, Jules. I’ll check my plans.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Sunday dinner · can you make it?' }).click();
  await expect(draft).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Sunday dinner · can you make it?' }).click();
  await expect(draft).toHaveCount(0);
});

test('OpenAI failure offers a starter draft and a safety hold pauses drafting', async ({ page }) => {
  let hold = false;
  await page.route('**/draft', (route) => route.fulfill({
    status: hold ? 422 : 503, json: { error: 'The demo server could not complete the request.' },
  }));
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Your membership renews next week', exact: true }).click();
  await page.getByRole('button', { name: 'Plan to cancel' }).click();
  await page.getByRole('button', { name: 'Prepare cancellation draft' }).click();
  await expect(page.getByText(/You can edit the starter draft/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue(/MG-48216/);
  hold = true;
  await page.getByRole('button', { name: 'Try an OpenAI draft' }).click();
  await expect(page.getByText('Drafting is paused for a safety review.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveCount(0);
});

test('edits made while an OpenAI upgrade is pending stay in the editor', async ({ page }) => {
  let finish;
  const responseReady = new Promise((resolve) => { finish = resolve; });
  await page.route('**/draft', async (route) => {
    await responseReady;
    await route.fulfill({ json: {
      draft: 'This is the OpenAI version.',
      usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 },
    } });
  });
  await page.getByRole('button', { name: 'Interview invitation · Product Intern' }).click();
  await page.getByRole('button', { name: 'Draft a confirmation' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue(/Product Intern/);
  await page.getByRole('button', { name: 'Close' }).click();
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Interview invitation · Product Intern' }).click();
  await page.getByRole('button', { name: 'Try an OpenAI draft' }).click();
  await expect(page.getByText('Generating draft with OpenAI…')).toBeVisible();
  await page.getByRole('textbox', { name: 'Editable draft' }).fill('I wrote my own reply here.');
  finish();
  await expect(page.getByText('Generating draft with OpenAI…')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue('I wrote my own reply here.');
});

test('Inbox shows send times and groups this week by day, then by week and month', async ({ page }) => {
  await page.getByRole('tab', { name: 'Inbox' }).click();
  await expect(page.getByRole('heading', { name: 'Upcoming deadlines' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Interview invitation · Product Intern' }).getByText('Sat 28 Nov, 08:42')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Week of 16 November' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Photos from Saturday' }).getByText('Tue 17 Nov, 20:52')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'September 2026' })).toBeVisible();
});

test('Inbox gives open deadlines precedence over the received date when shading rows', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-28T08:00:00Z') });
  await page.reload();
  await page.getByRole('tab', { name: 'Inbox' }).click();
  const earlier = page.getByRole('button', { name: 'Photos from Saturday' });
  const upcoming = page.getByRole('button', { name: 'Sunday dinner · can you make it?' });
  await expect(earlier.locator('../..')).toHaveCSS('background-color', 'rgb(239, 245, 236)');
  await expect(upcoming.locator('../..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(upcoming.getByRole('timer')).toBeVisible();
  await page.getByRole('tab', { name: 'Newest' }).click();
  await expect(upcoming.locator('../..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.clock.fastForward(8 * 3600 * 1000 + 2000);
  await expect(upcoming.locator('../..')).toHaveCSS('background-color', 'rgb(255, 243, 240)');
});

test('Morning Briefing includes recent email and calendar entries from today through day two', async ({ page }) => {
  await page.getByRole('button', { name: 'View Briefing', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Calendar · Today and the next two days' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Codex Community Event.*09:30–18:30/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Portfolio review/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Dinner at Jules.*Suggested from email/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Northstar Studio interview|Library reading session/ })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Your membership renews next week' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0);
});

test('generated briefing audio uses the current agenda and can be reset without another generation', async ({ page }) => {
  await connectDraftServer(page);
  const script = 'Marin recap of the membership renewal and the Codex Community Event.';
  let generations = 0;
  await page.route('**/briefing', (route) => {
    generations++;
    const { calendar, fresh } = route.request().postDataJSON();
    expect(fresh).toBe(true);
    expect(calendar.today).toBe('2026-11-28');
    expect(calendar.events).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Codex Community Event' })]));
    expect(calendar.events.some(({ title }) => title === 'Northstar Studio interview')).toBe(false);
    return route.fulfill({ json: {
      audioPath: '/test-briefing.wav', briefing: { script, sourceIds: ['gym'] }, cached: false,
      usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 },
    } });
  });
  await page.route('**/test-briefing.wav', (route) => route.fulfill({ path: 'assets/briefing-sir.wav' }));
  await page.getByRole('button', { name: 'View Briefing', exact: true }).click();
  await page.getByRole('button', { name: 'Generate with OpenAI' }).click();
  await expect(page.getByText(script, { exact: true })).toBeVisible();
  await expect(page.getByText('OpenAI audio ready to play.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset briefing' }).click();
  await expect(page.getByText('Briefing reset.')).toBeVisible();
  await expect(page.getByText(script, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Generate with OpenAI' })).toBeVisible();
  expect(generations).toBe(1);
  await page.getByRole('button', { name: 'Generate with OpenAI' }).click();
  await expect(page.getByText('OpenAI audio ready to play.')).toBeVisible();
  expect(generations).toBe(2);
});

test('a dismissed dinner proposal can be restored, accepted or used to draft another time', async ({ page }) => {
  await page.route('**/draft', (route) => {
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({ action: 'reply', messageId: 'dinner' });
    const intent = payload.eventReply.intent;
    if (intent === 'alternate') {
      expect(payload.eventReply.alternate).toEqual({ start: '2026-11-29T18:30:00.000Z', end: '2026-11-29T20:00:00.000Z' });
    } else expect(intent).toBe('confirm');
    return route.fulfill({ json: {
      draft: intent === 'confirm' ? 'Hi Jules, I can make it at 19:00.' : 'Hi Jules, would 19:30 work for dinner?',
      usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 },
    } });
  });
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Sunday dinner · can you make it?' }).click();
  await page.getByRole('button', { name: 'Review dinner invitation' }).click();
  await page.getByRole('button', { name: 'Draft dinner confirmation' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable event reply' })).toHaveValue(/I can make it.*19:00/);
  await page.getByRole('button', { name: 'Adjust proposed time' }).click();
  await page.getByRole('textbox', { name: 'Starts' }).fill('2026-11-29 19:30');
  await page.getByRole('button', { name: 'Draft request for this time' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable event reply' })).toHaveValue(/19:30/);
  await page.getByRole('button', { name: 'Dismiss proposal' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: /Restore Dinner at Jules/ }).click();
  await page.getByRole('button', { name: /Dinner at Jules.*19:00–21:00.*Suggested from email/ }).click();
  await expect(page.getByRole('textbox', { name: 'Editable event reply' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept proposed time' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /Dinner at Jules.*19:00–21:00.*On calendar/ })).toBeVisible();
});

test('reopening an older likely resolved email persists and briefing review stays silent', async ({ page }) => {
  await page.getByRole('button', { name: 'View Briefing', exact: true }).click();
  const briefing = page.getByRole('dialog');
  await expect(briefing.getByText(/Good morning, Sir/)).toBeVisible();
  await expect(briefing.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(briefing.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0);
  await briefing.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Inbox' }).click();
  const olderMail = page.getByRole('button', { name: 'December listings are out' });
  await expect(olderMail.getByText('Likely resolved')).toBeVisible();
  await olderMail.click();
  await page.getByRole('button', { name: 'Mark as open' }).click();
  await expect(page.getByRole('button', { name: 'Mark as handled' })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Inbox' }).click();
  await expect(olderMail.getByText('Likely resolved')).toHaveCount(0);
  await olderMail.click();
  await expect(page.getByRole('button', { name: 'Mark as handled' })).toBeVisible();
});

test('Gmail and Combined modes label email sources and make completed decisions usable during analysis', async ({ page }) => {
  const mail = { id: 'gmail:test-message', thread: 'gmail:test-thread', source: 'gmail', name: 'Dana',
    address: 'dana@example.test', subject: 'Interview from Gmail', body: 'Could you reply with your availability?',
    sent: '2026-11-28T07:30:00Z', received: '2026-11-28T07:30:00Z', tone: 'slate', category: 'Gmail' };
  const decision = { priority: 'urgent', reason: 'Dana expects a reply', summary: 'Dana is planning an interview',
    recommendedAction: 'Share your availability', requiresReply: true, deadline: null, appointment: null, evidence: null, safety: 'clear' };
  const state = { enabled: true, connected: true, revision: 1 };
  await page.route('**/gmail/state', (route) => route.fulfill({ json: state }));
  await page.route('**/gmail/refresh', (route) => route.fulfill({ json: { ...state, messages: [mail] } }));
  await page.route('**/gmail/disconnect', (route) => route.fulfill({ json: { ...state, connected: false, revision: 2 } }));
  await page.route('**/analysis/start', (route) => route.fulfill({ status: 202, json: { id: 'test-progress' } }));
  let done = false;
  await page.route('**/analysis/progress/test-progress', (route) => route.fulfill({ json: {
    status: done ? 'done' : 'running', total: 31, completed: done ? 31 : 1, failed: 0, cached: 0, decisions: { [mail.id]: decision },
  } }));
  await page.route('**/draft', (route) => {
    const data = route.request().postDataJSON();
    expect(data.action).toBe('reply');
    expect(data.messageId).toBe(mail.id);
    return route.fulfill({ json: { draft: data.instruction ? 'Thanks, Dana.' : 'Thank you for reaching out, Dana.',
      usage: { estimatedUsd: 0.001, capUsd: 0.25, paidCalls: 1 } } });
  });
  await connectDraftServer(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Check Gmail' }).click();
  await expect(page.getByText(/1 Gmail message available/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Inbox' }).click();
  const item = page.getByRole('button', { name: mail.subject, exact: true });
  await expect(item).toBeVisible();
  await expect(page.getByRole('button', { name: 'Interview invitation · Product Intern' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Combined Mode' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(item.getByText('Gmail', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Interview invitation · Product Intern' }).getByText('Demo', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Analyze inbox' }).click();
  await expect(page.getByText('Analyzing inbox · 1 of 31')).toBeVisible();
  await item.click();
  await expect(page.getByText('Response required', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Draft a reply' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue('Thank you for reaching out, Dana.');
  await page.getByRole('button', { name: 'Make it shorter' }).click();
  await expect(page.getByRole('textbox', { name: 'Editable draft' })).toHaveValue('Thanks, Dana.');
  await expect(page.getByRole('button', { name: 'Open Gmail' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  done = true;
  await expect(page.getByText('Analyzing inbox · 1 of 31')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'View Briefing', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: mail.subject })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Disconnect Gmail' }).click();
  await expect(page.getByText('Gmail disconnected.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Good morning, Malik.' })).toBeVisible();
});

test('laptop Gmail demo imports after consent and analyzes only a selected audience email', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install({ time: new Date('2026-11-28T10:00:00Z') });
  await connectDraftServer(page);
  const mail = (id, subject) => ({ id: `gmail:${id}`, thread: `gmail:${id}`, source: 'gmail', name: 'Demo sender',
    address: 'demo-sender@example.test', subject, body: 'Could you respond to confirm the demo rehearsal?',
    sent: '2026-11-28T09:00:00Z', received: '2026-11-28T09:00:00Z', tone: 'slate', category: 'Gmail' });
  const seed = mail('seed', 'An existing demo email');
  const arrival = { ...mail('arrival', 'Audience interview request'),
    body: 'Please confirm whether you can attend the interview at our only available slot.' };
  const emailAddress = 'inboxpilot-stage@example.test';
  let consent = false;
  let delivered = false;
  let analysisRequests = 0;
  const state = () => ({ enabled: true, connected: consent, revision: consent ? 1 : 0, emailAddress: consent ? emailAddress : undefined });
  await page.route('**/gmail/state', (route) => route.fulfill({ json: state() }));
  await page.route('**/gmail/connect', (route) => route.fulfill({ json: { url: 'https://accounts.google.com/demo-sign-in' } }));
  await page.route('**/gmail/refresh', (route) => route.fulfill({ json: { ...state(), messages: delivered ? [arrival, seed] : [seed] } }));
  await page.evaluate(() => { window.open = () => ({ focus() {} }); });
  await page.route('**/analysis/start', (route) => {
    analysisRequests++;
    expect(route.request().postDataJSON()).toEqual({ mode: 'gmail', messageIds: [arrival.id] });
    return route.fulfill({ status: 202, json: { id: 'selected-gmail' } });
  });
  await page.route('**/analysis/progress/selected-gmail', (route) => route.fulfill({ json: {
    status: 'done', total: 1, completed: 1, cached: 0, failed: 0,
    decisions: { [arrival.id]: { priority: 'important', safety: 'clear', requiresReply: true, reason: 'Rehearsal confirmation requested',
      summary: 'Confirm the interview', recommendedAction: 'Reply to the sender', deadline: null,
      appointment: { title: 'Audience interview', start: '2026-12-02T14:00:00+01:00', end: '2026-12-02T14:30:00+01:00', location: 'Video call', evidence: arrival.body },
      evidence: arrival.body } },
  } }));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Connect Gmail' }).click();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  consent = true;
  await page.clock.fastForward(1000);
  await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: seed.subject }).getByText('Not analyzed')).toBeVisible();
  const sync = page.getByRole('toolbar', { name: 'Gmail sync' });
  await expect(sync.getByRole('button', { name: 'Refresh Gmail' })).toBeVisible();
  const searchBounds = await page.getByRole('textbox', { name: 'Search inbox' }).locator('..').boundingBox();
  const syncBounds = await sync.boundingBox();
  expect(syncBounds.y).toBeGreaterThan(searchBounds.y);
  expect(Math.abs(syncBounds.x - searchBounds.x)).toBeLessThan(2);
  await sync.getByRole('button', { name: 'Show linked email' }).click();
  await expect(sync.getByRole('button', { name: `Linked email · ${emailAddress}` })).toBeVisible();
  await page.getByRole('button', { name: 'Watch live arrivals' }).click();
  delivered = true;
  await page.clock.fastForward(9000);
  const received = page.getByRole('button', { name: arrival.subject });
  await expect(received.getByText('Not analyzed')).toBeVisible();
  expect(analysisRequests).toBe(0);
  await page.getByRole('checkbox', { name: `Select ${arrival.subject} for analysis` }).click();
  await page.getByRole('button', { name: 'Analyze selected', exact: true }).click();
  await expect(received.getByText('Important', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: seed.subject }).getByText('Not analyzed')).toBeVisible();
  expect(analysisRequests).toBe(1);
  await received.click();
  await page.getByRole('button', { name: 'Preview calendar event' }).click();
  const event = page.getByRole('dialog');
  await expect(event.getByRole('button', { name: 'Draft decline reply' })).toBeVisible();
  await expect(event.getByRole('button', { name: /adjust proposed|draft alternative/i })).toHaveCount(0);
  await event.getByRole('button', { name: 'Back to email' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Today' }).click();
  await expect(page.getByText('2 Gmail messages', { exact: true })).toHaveCount(0);
  await expect(sync).toHaveCount(0);
});

test('Combined Newest brings live Spam arrivals to the top and accepts mixed-source selection', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install({ time: new Date('2026-11-28T10:00:00Z') });
  await expect(page.getByText('VIENNA · 09:00', { exact: true })).toBeVisible();
  await connectDraftServer(page);
  const state = { enabled: true, connected: true, revision: 1, emailAddress: 'inboxpilot-stage@example.test' };
  const seed = { id: 'gmail:seed', thread: 'gmail:seed', source: 'gmail', name: 'Demo sender', address: 'sender@example.test',
    subject: 'Earlier Gmail arrival', body: 'An earlier message.', sent: '2026-11-28T09:00:00Z',
    received: '2026-11-28T09:00:00Z', tone: 'slate', category: 'Gmail' };
  const spam = { ...seed, id: 'gmail:spam', thread: 'gmail:spam', subject: 'Audience email in Spam', gmailSpam: true,
    sent: '2026-11-26T09:00:00Z', received: '2026-11-28T09:59:00Z' };
  let checks = 0;
  let analysisRequests = 0;
  await page.route('**/gmail/state', (route) => route.fulfill({ json: state }));
  await page.route('**/gmail/refresh', (route) => route.fulfill({ json: { ...state, messages: ++checks >= 3 ? [seed, spam] : [seed] } }));
  await page.route('**/analysis/start', (route) => {
    analysisRequests++;
    expect(route.request().postDataJSON()).toEqual({ mode: 'combined', messageIds: [spam.id, 'interview'] });
    return route.fulfill({ status: 202, json: { id: 'combined-spam' } });
  });
  await page.route('**/analysis/progress/combined-spam', (route) => route.fulfill({ json: {
    status: 'done', total: 2, completed: 2, cached: 0, failed: 0, decisions: {},
  } }));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Check Gmail' }).click();
  await expect(page.getByText(/1 Gmail message available/)).toBeVisible();
  await page.getByRole('button', { name: 'Combined Mode' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('VIENNA · 11:00', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Inbox' }).click();
  await page.getByRole('tab', { name: 'Newest' }).click();
  await expect(page.getByRole('heading', { name: 'Upcoming deadlines' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Watch live arrivals' }).click();
  await page.clock.fastForward(9000);
  await expect.poll(() => checks).toBe(2);
  await expect(page.getByRole('button', { name: 'Refresh Gmail' })).toBeEnabled();
  await page.clock.fastForward(9000);
  const arrival = page.getByRole('button', { name: spam.subject });
  await expect(arrival.getByText('Spam', { exact: true })).toBeVisible();
  await expect(arrival.getByText('Gmail', { exact: true })).toBeVisible();
  const names = await page.getByRole('checkbox', { name: /^Select .* for analysis$/ }).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  expect(names.slice(0, 2)).toEqual([`Select ${spam.subject} for analysis`, `Select ${seed.subject} for analysis`]);
  expect(names).toContain('Select Interview invitation · Product Intern for analysis');
  expect(analysisRequests).toBe(0);
  await page.getByRole('checkbox', { name: `Select ${spam.subject} for analysis` }).click();
  await page.getByRole('checkbox', { name: 'Select Interview invitation · Product Intern for analysis' }).click();
  await page.getByRole('button', { name: 'Analyze selected', exact: true }).click();
  await expect(page.getByText('OpenAI analysis complete.')).toBeVisible();
  expect(analysisRequests).toBe(1);
  const earlier = page.getByRole('button', { name: seed.subject });
  await earlier.click();
  await page.getByRole('button', { name: 'Mark as spam' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('checkbox', { name: 'Spam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Spam', exact: true })).toBeVisible();
  await expect(earlier.getByText('Spam', { exact: true })).toBeVisible();
  await earlier.click();
  await page.getByRole('button', { name: 'Remove spam tag' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(earlier).toHaveCount(0);
  await expect(arrival).toBeVisible();
  expect(analysisRequests).toBe(1);
});

test('C: play and pause the actual audio, resume, and navigate to a source', async ({ page }) => {
  await page.getByRole('button', { name: 'Play email sample' }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText(/0:0[1-9] \/ 0:41/)).toBeVisible();
  await expect(page.getByText(/BUNDLED DEMO.*MARIN AI VOICE/)).toBeVisible();
  await expect(page.getByText(/Good morning, Sir\. You have three important updates today/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText('Transcript', { exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Your membership renews next week', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your membership renews next week' })).toBeVisible();
});

test('changing the form of address changes the cached audio and transcript', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  const audio = page.waitForRequest((request) => request.url().includes('briefing-malik.wav'));
  await page.getByRole('button', { name: 'Malik', exact: true }).click();
  await audio;
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Play email sample' }).click();
  await expect(page.getByText(/Good morning, Malik\. You have three important updates today/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restart briefing' }).click();
  await expect(page.getByText(/0:0[1-9] \/ 0:41/)).toBeVisible();
});

test('safety review leaves the original visible and the inbox remains searchable', async ({ page }) => {
  await page.getByRole('button', { name: '4 To review' }).click();
  await page.getByRole('button', { name: 'A message about yesterday' }).click();
  await expect(page.getByText('Safety review', { exact: true })).toBeVisible();
  await expect(page.getByText(/I know where you live/)).toBeVisible();
  await expect(page.getByRole('button', { name: /draft/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'All mail', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search inbox' }).fill('Design Ledger');
  await expect(page.getByText('1 message', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /The Design Ledger/ })).toBeVisible();
});
