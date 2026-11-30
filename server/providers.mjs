import WebSocket from 'ws';
import { RequestError } from './storage.mjs';

export const TEXT_MODEL = 'gpt-6-luna';
export const MODERATION_MODEL = 'omni-moderation-latest';
export const AUDIO_MODEL = 'gpt-realtime-2.1-mini';
export const VOICE = 'marin';
export const AUDIO_SAMPLE_RATE = 24_000;
const maxBytes = AUDIO_SAMPLE_RATE * 2 * 24;

function providerError() {
  return new RequestError(502, 'OpenAI could not complete this operation. Check the key, API access and quota on your server.');
}

export function openAI(key, { transport = fetch, Socket = WebSocket } = {}) {
  async function post(endpoint, body) {
    try {
      const response = await transport(`https://api.openai.com/v1/${endpoint}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(18_000),
      });
      if (!response.ok) throw providerError();
      return await response.json();
    } catch {
      throw providerError();
    }
  }

  return {
    responses: (body) => post('responses', body),
    moderate: (input) => post('moderations', { model: MODERATION_MODEL, input }),
    speak: (script, maxOutputTokens) => new Promise((resolve, reject) => {
      const ws = new Socket(`wss://api.openai.com/v1/realtime?model=${AUDIO_MODEL}`, {
        headers: { Authorization: `Bearer ${key}` },
        handshakeTimeout: 12_000,
      });
      const chunks = [];
      let bytes = 0;
      let transcript = '';
      let finished = false;
      const timer = setTimeout(() => finish(providerError()), 48_000);

      function finish(error, usage) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        ws.close();
        if (error) reject(error);
        else resolve({ pcm: Buffer.concat(chunks), transcript, usage });
      }

      function send(value) {
        ws.send(JSON.stringify(value), (error) => { if (error) finish(providerError()); });
      }

      ws.on('error', () => finish(providerError()));
      ws.on('close', () => finish(providerError()));
      ws.on('message', (raw) => {
        try {
          const event = JSON.parse(raw.toString());
          switch (event.type) {
            case 'session.created':
              send({
                type: 'session.update',
                session: {
                  type: 'realtime',
                  output_modalities: ['audio'],
                  audio: {
                    input: { turn_detection: null },
                    output: { voice: VOICE, format: { type: 'audio/pcm', rate: AUDIO_SAMPLE_RATE } },
                  },
                },
              });
              break;
            case 'session.updated':
              send({
                type: 'response.create',
                response: {
                  conversation: 'none',
                  output_modalities: ['audio'],
                  max_output_tokens: maxOutputTokens,
                  instructions: 'You are a calm, professional personal assistant. Use a warm, steady speaking pace. Read the supplied line exactly as written, with a natural ending. Do not add introductions, filler or commentary.',
                  input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: script }] }],
                },
              });
              break;
            case 'response.output_audio.delta': {
              const chunk = Buffer.from(event.delta, 'base64');
              bytes += chunk.length;
              if (bytes > maxBytes) finish(providerError());
              else chunks.push(chunk);
              break;
            }
            case 'response.output_audio_transcript.done':
              transcript = event.transcript;
              break;
            case 'response.done':
              if (event.response?.status !== 'completed' || !bytes || bytes % 2 !== 0 || !transcript) finish(providerError());
              else finish(null, event.response.usage);
              break;
            case 'error':
              finish(providerError());
              break;
          }
        } catch {
          finish(providerError());
        }
      });
    }),
  };
}
