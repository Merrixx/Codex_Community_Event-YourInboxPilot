import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildBriefing, formsOfAddress, staticVoiceLines } from '../src/voice.ts';
import { stitchVoice } from '../server/pcm.mjs';
import { AUDIO_SAMPLE_RATE } from '../server/providers.mjs';
import { keyFor } from '../server/storage.mjs';
import { audioAsset, audioIndex, bundledAudioIndex, bundledVoiceClip, voiceBankPath, voiceLineRequest, voiceLineRequests } from '../server/voice-bank.mjs';

const cache = process.argv[2] || '.inboxpilot';
const indexPath = new URL('../assets/marin-audio-index.json', import.meta.url);
if (cache === '--index-only') {
  writeFileSync(indexPath, JSON.stringify(bundledAudioIndex(), null, 2) + '\n');
  process.exit(0);
}

function readClip(line) {
  let saved = bundledVoiceClip(line);
  for (const request of voiceLineRequests(line)) {
    if (saved !== undefined) break;
    try {
      const record = JSON.parse(readFileSync(join(cache, `${keyFor(request)}.json`), 'utf8'));
      saved = typeof record === 'string' ? record : record.pcm;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (typeof saved !== 'string') throw Error(`Expected a recorded clip for ${line.id}.`);
  const pcm = Buffer.from(saved, 'base64');
  if (pcm.length < 2 || pcm.length % 2 || pcm.length > AUDIO_SAMPLE_RATE * 2 * 15) {
    throw Error(`Invalid recorded clip for ${line.id}.`);
  }
  return pcm;
}

const bank = Object.fromEntries(staticVoiceLines.map((line) => {
  const key = keyFor(voiceLineRequest(line));
  const pcm = readClip(line);
  return [key, { ...audioAsset(line, pcm, `assets/marin-voice-lines.json#${key}`), pcm: pcm.toString('base64') }];
}));
const recordings = Object.keys(formsOfAddress).map((address) => [
  address, stitchVoice(buildBriefing(address).lines.map(readClip), AUDIO_SAMPLE_RATE),
]);

writeFileSync(voiceBankPath, JSON.stringify(bank, null, 2) + '\n');
for (const [address, wav] of recordings) {
  writeFileSync(new URL(`../assets/briefing-${address}.wav`, import.meta.url), wav);
  console.log(`${address}: ${((wav.length - 44) / (AUDIO_SAMPLE_RATE * 2)).toFixed(2)} seconds`);
}
writeFileSync(indexPath, JSON.stringify(audioIndex(bank), null, 2) + '\n');
console.log(`Packaged ${Object.keys(bank).length} reusable lines from recorded audio.`);
