import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

function boxes(bytes: Buffer, start = 0, end = bytes.length): { type: string; body: number; end: number }[] {
  const result = [];
  for (let i = start; i + 8 <= end;) {
    let size = bytes.readUInt32BE(i), header = 8;
    if (size === 1) { size = Number(bytes.readBigUInt64BE(i + 8)); header = 16; }
    if (!size) size = end - i;
    if (size < header || i + size > end) throw new Error('Invalid MP4 box');
    result.push({ type: bytes.toString('ascii', i + 4, i + 8), body: i + header, end: i + size }); i += size;
  }
  return result;
}

function find(bytes: Buffer, type: string, start = 0, end = bytes.length): ReturnType<typeof boxes>[number] | undefined {
  for (const box of boxes(bytes, start, end)) {
    if (box.type === type) return box;
    if (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(box.type)) {
      const nested = find(bytes, type, box.body, box.end);
      if (nested) return nested;
    }
  }
}

it.each([
  { name: 'ricorrenza-mobile-v3.mp4', width: 1080, height: 1920, frames: 427 },
  { name: 'ricorrenza-desktop-v3.mp4', width: 1920, height: 1080, frames: 240 },
])('ships fast-start 1080p High-profile H.264 with clean 2s keyframes for $name', ({ name, width, height, frames }) => {
  const bytes = readFileSync(new URL(`../public/media/cinematic/${name}`, import.meta.url));
  const top = boxes(bytes).map(box => box.type);
  expect(top.indexOf('moov')).toBeLessThan(top.indexOf('mdat'));

  const track = find(bytes, 'tkhd')!;
  expect(bytes.readUInt32BE(track.body + 76) / 65536).toBe(width);
  expect(bytes.readUInt32BE(track.body + 80) / 65536).toBe(height);

  const description = find(bytes, 'stsd')!;
  expect(bytes.toString('ascii', description.body + 12, description.body + 16)).toBe('avc1');
  const avcC = boxes(bytes, description.body + 16 + 78, description.end).find(box => box.type === 'avcC')!;
  expect(bytes[avcC.body + 1]).toBe(0x64);
  expect(bytes[avcC.body + 3]).toBe(0x28);

  const sync = find(bytes, 'stss')!, count = bytes.readUInt32BE(sync.body + 4);
  const keyframes = Array.from({ length: count }, (_, i) => bytes.readUInt32BE(sync.body + 8 + i * 4));
  expect(keyframes[0]).toBe(1);
  expect(count).toBeGreaterThanOrEqual(5);
  expect(Math.max(...keyframes.slice(1).map((frame, i) => frame - keyframes[i]))).toBeLessThanOrEqual(48);
  expect(bytes.readUInt32BE(find(bytes, 'stsz')!.body + 8)).toBe(frames);
});

it('includes crisp full-resolution first-frame posters for both device clips', () => {
  for (const name of ['ricorrenza-start-v2.webp', 'ricorrenza-desktop-start-v2.webp']) {
    const image = readFileSync(new URL(`../public/media/cinematic/${name}`, import.meta.url));
    expect(image.toString('ascii', 0, 4)).toBe('RIFF');
    expect(image.toString('ascii', 8, 12)).toBe('WEBP');
    expect(image.length).toBeGreaterThan(50000);
  }
});
