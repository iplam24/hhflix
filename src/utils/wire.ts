const WIRE_SECRET = 'xp_9f3b7d1a4c8e2f60';

const textDecoder = new TextDecoder();

function hashStr32(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function deriveKeyByteStream(salt: string, length: number): Uint8Array {
  const seedStr = `${salt}:${WIRE_SECRET}`;
  let s0 = hashStr32(seedStr, 0x811c9dc5) || 1;
  let s1 = hashStr32(seedStr, 0x9e3779b1) || 2;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    s0 ^= s0 << 13;
    s0 ^= s0 >>> 17;
    s0 ^= s0 << 5;
    s1 = (Math.imul(s1, 1664525) + 1013904223) >>> 0;
    out[i] = ((s0 ^ s1) >>> ((i & 3) * 8)) & 0xff;
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function signRequest(pathAndQuery: string, ts: number): string {
  const base = `${ts}:${pathAndQuery}:${WIRE_SECRET}`;
  const a = hashStr32(base, 0x811c9dc5).toString(16).padStart(8, '0');
  const b = hashStr32(base, 0x9e3779b1).toString(16).padStart(8, '0');
  return `${a}${b}`;
}

export interface EncodedEnvelope {
  s: string;
  d: string;
}

export function decodePayload<T>(envelope: EncodedEnvelope): T {
  const xored = base64ToBytes(envelope.d);
  const key = deriveKeyByteStream(envelope.s, xored.length);
  const plain = new Uint8Array(xored.length);
  for (let i = 0; i < xored.length; i += 1) {
    plain[i] = xored[i] ^ key[i];
  }
  return JSON.parse(textDecoder.decode(plain)) as T;
}
