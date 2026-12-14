import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHAT_IMAGE_BYTES,
  decryptChatPayload,
  deriveThreadFingerprint,
  encryptChatPayload,
  validateChatImageSize,
} from './e2ee';

test('validateChatImageSize enforces 100 MB maximum limit in Uzbek', () => {
  assert.doesNotThrow(() => validateChatImageSize(1024));
  assert.doesNotThrow(() => validateChatImageSize(MAX_CHAT_IMAGE_BYTES));
  assert.throws(
    () => validateChatImageSize(MAX_CHAT_IMAGE_BYTES + 1),
    /Rasm hajmi 100 MB dan oshmasligi kerak/,
  );
});

test('encryptChatPayload and decryptChatPayload round-trip cleanly and derive fingerprint', async () => {
  const fp1 = await deriveThreadFingerprint(12, 'buyer-abc');
  const fp2 = await deriveThreadFingerprint(12, 'buyer-abc');
  const fpOther = await deriveThreadFingerprint(13, 'buyer-abc');

  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fpOther);

  const secretText = 'Assalomu alaykum, IMEI hujjati mavjud!';
  const cipher = await encryptChatPayload(secretText, 12, 'buyer-abc');
  assert.notEqual(cipher, secretText);

  const decrypted = await decryptChatPayload(cipher, 12, 'buyer-abc');
  assert.equal(decrypted, secretText);

  const wrongKey = await decryptChatPayload(cipher, 99, 'other-buyer');
  assert.equal(wrongKey, null);
});
