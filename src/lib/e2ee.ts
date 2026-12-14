export const MAX_CHAT_IMAGE_BYTES = 100 * 1024 * 1024; // 100 MB

export function validateChatImageSize(sizeBytes: number): void {
  if (sizeBytes > MAX_CHAT_IMAGE_BYTES) {
    throw new Error('Rasm hajmi 100 MB dan oshmasligi kerak.');
  }
}

export async function deriveThreadFingerprint(listingId: number, buyerKey: string): Promise<string> {
  const seed = `stockflow-bozor-e2ee:${listingId}:${buyerKey}`;
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    const encoded = new TextEncoder().encode(seed);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const bytes = Array.from(new Uint8Array(digest)).slice(0, 4);
    return bytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('-');
  }
  return `E2EE-${listingId}`;
}

export async function encryptChatPayload(
  plaintext: string,
  listingId: number,
  buyerKey: string,
): Promise<string> {
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    return `e2ee:${Buffer.from(plaintext, 'utf8').toString('base64')}`;
  }
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.digest(
    'SHA-256',
    enc.encode(`stockflow-bozor-key:${listingId}:${buyerKey}`),
  );
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    enc.encode(plaintext),
  );
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  let binary = '';
  for (let i = 0; i < combined.length; i += 1) {
    binary += String.fromCharCode(combined[i]);
  }
  return btoa(binary);
}

export async function decryptChatPayload(
  cipherBase64: string,
  listingId: number,
  buyerKey: string,
): Promise<string | null> {
  if (!cipherBase64 || typeof globalThis.crypto?.subtle === 'undefined') return null;
  try {
    const binary = atob(cipherBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const iv = bytes.slice(0, 12);
    const data = bytes.slice(12);
    const enc = new TextEncoder();
    const keyMaterial = await globalThis.crypto.subtle.digest(
      'SHA-256',
      enc.encode(`stockflow-bozor-key:${listingId}:${buyerKey}`),
    );
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyMaterial,
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      data,
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}
