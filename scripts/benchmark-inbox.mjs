import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inbox } from '../src/fixtures.ts';
import { openAI, TEXT_MODEL } from '../server/providers.mjs';
import { createService } from '../server/service.mjs';
import { openStorage } from '../server/storage.mjs';

const key = process.env.OPENAI_API_KEY?.trim();
const cap = Number(process.env.AI_BUDGET_USD || '0.25');
if (!key || !Number.isFinite(cap) || cap <= 0) throw Error('A configured API key and positive local budget are required.');
const store = openStorage(resolve('.inboxpilot'), cap);
const service = createService(openAI(key), store);
const run = randomBytes(8).toString('hex');
const results = [];
for (const count of [10, 25, 50]) {
  const messages = Array.from({ length: count }, (_, index) => ({
    ...inbox[index % inbox.length],
    ...(index >= inbox.length && {
      id: `benchmark-followup-${index}`,
      subject: `Follow-up · ${inbox[index % inbox.length].subject}`,
    }),
  }));
  for (const concurrency of [1, 2]) {
    const before = store.usage();
    const start = performance.now();
    const roster = messages.map((message) => ({
      ...message, body: `${message.body}\n\nSynthetic benchmark reference: ${run}-${count}-${concurrency}`,
    }));
    const result = await service.analyze(roster, { namespace: `benchmark-${run}-${count}-${concurrency}`, concurrency, partial: true });
    const durationMs = performance.now() - start;
    const usage = store.usage();
    const row = {
      count, concurrency, processed: result.completed - result.failed, failed: result.failed,
      totalMs: Math.round(durationMs), averageMs: Math.round(durationMs / count),
      estimatedUsd: +(usage.estimatedUsd - before.estimatedUsd).toFixed(6),
      paidRequests: usage.paidCalls - before.paidCalls,
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}
writeFileSync('.inboxpilot/benchmark-results.json', JSON.stringify({ model: TEXT_MODEL, results, usage: store.usage() }, null, 2));
if (results.some(({ failed }) => failed)) process.exitCode = 1;
