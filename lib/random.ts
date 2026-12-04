/**
 * An integer in [0, n) from the platform's CSPRNG — Web Crypto, in Node and the browser alike: a
 * sign-in code's digits, a first password's letters. Rejection sampling keeps every value equally
 * likely: a plain `% n` of a 32-bit draw leans to the small values when n does not divide 2³².
 */
export function cryptoInt(n: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  do globalThis.crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}
