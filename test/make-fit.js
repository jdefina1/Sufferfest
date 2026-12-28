// Hand-built .fit: file with sport + local time + per-second heart rate
export function makeFit({ start, seconds, bpm, offset = -8 * 3600, sport = 1, sub = 0, junk = true }) {
  const E = 631065600, b = [];
  const u32 = (v) => b.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  // record: timestamp, HR (+ one developer field)
  b.push(junk ? 0x60 : 0x40, 0, 0, 20, 0, 2, 253, 4, 0x86, 3, 1, 2);
  if (junk) b.push(1, 0, 2, 0);
  for (let i = 0; i < seconds; i++) { b.push(0); u32(start - E + i); b.push(typeof bpm === "function" ? bpm(i) : bpm); if (junk) b.push(9, 9); }
  b.push(0x41, 0, 0, 18, 0, 5, 253, 4, 0x86, 2, 4, 0x86, 7, 4, 0x86, 5, 1, 0, 6, 1, 0);
  b.push(1); u32(start - E + seconds); u32(start - E); u32(seconds * 1000); b.push(sport, sub);
  b.push(0x42, 0, 0, 34, 0, 2, 253, 4, 0x86, 5, 4, 0x86);
  b.push(2); u32(start - E + seconds); u32(start - E + seconds + offset);
  const n = b.length;
  return new Uint8Array([14, 0x20, 0, 0, n & 255, (n >> 8) & 255, (n >> 16) & 255, 0, 46, 70, 73, 84, 0, 0, ...b, 0, 0]);
}
