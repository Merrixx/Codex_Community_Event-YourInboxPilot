export function packWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function unpackWav(bytes, sampleRate) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    throw Error('Expected a WAV recording.');
  }
  let formatValid = false;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const tag = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const chunk = offset + 8;
    if (chunk + size > bytes.length) break;
    if (tag === 'fmt ' && size >= 16) {
      formatValid = bytes.readUInt16LE(chunk) === 1 && bytes.readUInt16LE(chunk + 2) === 1
        && bytes.readUInt32LE(chunk + 4) === sampleRate && bytes.readUInt16LE(chunk + 14) === 16;
    }
    if (tag === 'data' && formatValid && size > 0 && size % 2 === 0) {
      return bytes.subarray(chunk, chunk + size);
    }
    offset = chunk + size + (size % 2);
  }
  throw Error('Expected mono, 16-bit PCM at the configured sample rate.');
}

export function stitchVoice(lines, sampleRate) {
  const pause = Buffer.alloc(Math.round(sampleRate * 0.13) * 2);
  const pad = Math.round(sampleRate * 0.035) * 2;
  const sequence = lines.flatMap((pcm, index) => {
    if (pcm.length < 2 || pcm.length % 2) throw Error('Invalid PCM clip length.');
    let first = 0;
    let end = pcm.length;
    while (first < end && Math.abs(pcm.readInt16LE(first)) < 100) first += 2;
    while (first < end && Math.abs(pcm.readInt16LE(end - 2)) < 100) end -= 2;
    const trimmed = first === end ? pcm : pcm.subarray(Math.max(first - pad, 0), Math.min(end + pad, pcm.length));
    return index === 0 ? [trimmed] : [pause, trimmed];
  });
  return packWav(Buffer.concat(sequence), sampleRate);
}
