import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AUDIO_MODEL, VOICE } from './providers.mjs';
import { keyFor } from './storage.mjs';
import { buildBriefing, formsOfAddress } from '../src/voice.ts';

export const voiceBankPath = new URL('../assets/marin-voice-lines.json', import.meta.url);
const language = 'en';

function categoryOf(id) {
  if (id.startsWith('greet-')) return 'greeting';
  if (id.startsWith('briefing-')) return 'briefing';
  if (id.startsWith('update-')) return 'personalized update';
  return id;
}

export function audioAsset(line, bytes, location, status = line.kind === 'static' ? 'static' : 'dynamic') {
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  return { id: status === 'dynamic' ? `${line.id}:${contentHash.slice(0, 16)}` : line.id,
    text: line.text, voice: VOICE, language, location, category: categoryOf(line.id), status, contentHash };
}

export function voiceLineRequest(line) {
  return {
    operation: 'voice-line', version: 3, model: AUDIO_MODEL, voice: VOICE, language,
    text: line.text.trim().replace(/\s+/g, ' '),
  };
}

export function voiceLineRequests(line) {
  const request = voiceLineRequest(line);
  const { language: _language, ...legacy } = request;
  return [
    request,
    { ...legacy, version: 2 },
    ...['static', 'detail'].map((kind) => ({
      operation: 'voice-line', version: 1, model: AUDIO_MODEL, voice: VOICE, kind, text: line.text,
    })),
  ];
}

function loadBank() {
  try {
    return JSON.parse(readFileSync(voiceBankPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export const bundledVoiceBank = loadBank();

export function bundledVoiceClip(line, bank = bundledVoiceBank) {
  for (const request of voiceLineRequests(line)) {
    const pcm = bank[keyFor(request)]?.pcm;
    if (pcm) return pcm;
  }
}

function loadBriefings() {
  return new Map(Object.keys(formsOfAddress).flatMap((address) => {
    const { script } = buildBriefing(address);
    const id = `briefing-${address}`;
    const location = `assets/${id}.wav`;
    try {
      const bytes = readFileSync(new URL(`../${location}`, import.meta.url));
      return [[script, { bytes, ...audioAsset({ id, text: script }, bytes, location, 'static') }]];
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }));
}

const briefings = loadBriefings();
export const bundledBriefing = (script) => briefings.get(script);
export function bundledAudioIndex() {
  return audioIndex(bundledVoiceBank);
}

export function audioIndex(bank) {
  return [
    ...Object.entries(bank).map(([key, value]) =>
      audioAsset(value, Buffer.from(value.pcm, 'base64'), `assets/marin-voice-lines.json#${key}`, 'static')),
    ...[...loadBriefings().values()].map(({ bytes, ...asset }) => asset),
  ];
}
