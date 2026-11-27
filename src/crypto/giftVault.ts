import { EligramLevel, EncryptedPayload, PixelArtReveal } from '../types/eligram';
import { computeSolutionHash } from '../engine/topology';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveSolutionAesKey(
  bits: number[],
  salt: Uint8Array
): Promise<CryptoKey> {
  const canonical = new Uint8Array(bits.map((b) => (b === 1 ? 1 : 0)));
  const digest = await crypto.subtle.digest('SHA-256', canonical.buffer as ArrayBuffer);
  const baseKey = await crypto.subtle.importKey('raw', digest, 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt.buffer as ArrayBuffer,
      info: new TextEncoder().encode('eligram-keepsake-v1'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptRevealWithSolution(
  reveal: PixelArtReveal,
  solutionBits: number[]
): Promise<EncryptedPayload> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveSolutionAesKey(solutionBits, salt);
  const plainBytes = new TextEncoder().encode(JSON.stringify(reveal));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    plainBytes
  );
  return {
    saltHex: bytesToHex(salt),
    ivHex: bytesToHex(iv),
    cipherTextBase64: bytesToBase64(new Uint8Array(cipherBuf)),
    checkHash: computeSolutionHash(solutionBits),
  };
}

export async function decryptRevealWithSolution(
  payload: EncryptedPayload,
  playerBits: number[]
): Promise<PixelArtReveal | null> {
  if (computeSolutionHash(playerBits) !== payload.checkHash) {
    return null;
  }
  try {
    const salt = hexToBytes(payload.saltHex);
    const iv = hexToBytes(payload.ivHex);
    const cipherBytes = base64ToBytes(payload.cipherTextBase64);
    const key = await deriveSolutionAesKey(playerBits, salt);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      cipherBytes.buffer as ArrayBuffer
    );
    const json = new TextDecoder().decode(plainBuf);
    return JSON.parse(json) as PixelArtReveal;
  } catch {
    return null;
  }
}

export interface EligramGiftPackFile {
  magic: 'ELIGRAM_PACK_V1';
  createdAt: string;
  packTitle: string;
  levels: EligramLevel[];
}

export function serializeGiftPack(title: string, levels: EligramLevel[]): string {
  const pack: EligramGiftPackFile = {
    magic: 'ELIGRAM_PACK_V1',
    createdAt: new Date().toISOString(),
    packTitle: title,
    levels,
  };
  return JSON.stringify(pack, null, 2);
}

export function parseGiftPack(rawJson: string): EligramGiftPackFile {
  const parsed = JSON.parse(rawJson) as EligramGiftPackFile;
  if (parsed.magic !== 'ELIGRAM_PACK_V1' || !Array.isArray(parsed.levels)) {
    throw new Error('Invalid .eligram gift pack format.');
  }
  return parsed;
}
