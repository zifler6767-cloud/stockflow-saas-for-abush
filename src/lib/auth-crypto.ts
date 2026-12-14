import crypto from 'crypto';

const SCRYPT_KEYLEN = 64;
const SESSION_DAYS = 14;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getSessionExpiryDate(days = SESSION_DAYS): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

const URL_PATTERN = /\b(?:https?:\/\/|www\.|t\.me\/|bit\.ly\/|tinyurl\.com\/|clck\.ru\/)\S+/i;
const SCAM_PHRASE_PATTERN =
  /(?:oldindan\s+to['‘’]?lov|avans\s+tashla|karta\s+raqam|parol(?:ingiz)?ni\s+yuboring|sms\s+kod|tasdiqlash\s+kodi|havolaga\s+(?:o['‘’]?ting|kiring)|link\s+orqali\s+to['‘’]?lang)/i;

export function detectSuspiciousContent(text: string): {
  isSuspicious: boolean;
  warningNote: string;
} {
  const clean = (text || '').trim();
  if (!clean) {
    return { isSuspicious: false, warningNote: '' };
  }

  const hasUrl = URL_PATTERN.test(clean);
  const hasScamPhrase = SCAM_PHRASE_PATTERN.test(clean);

  if (hasUrl && hasScamPhrase) {
    return {
      isSuspicious: true,
      warningNote:
        'Xavfsizlik ogohlantirishi: Xabarda tashqi havola va oldindan to‘lov/shaxsiy ma’lumot so‘rovi aniqlandi. Havolaga o‘tmang va oldindan pul o‘tkazmang.',
    };
  }

  if (hasUrl) {
    return {
      isSuspicious: true,
      warningNote:
        'Diqqat: Xabarda tashqi havola mavjud. Noma’lum saytlarga kirmang va karta ma’lumotlarini kiritmang.',
    };
  }

  if (hasScamPhrase) {
    return {
      isSuspicious: true,
      warningNote:
        'Ehtiyot bo‘ling: Oldindan to‘lov, SMS kod yoki karta ma’lumotlarini faqat qurilmani shaxsan tekshirgandan keyin muhokama qiling.',
    };
  }

  return { isSuspicious: false, warningNote: '' };
}
