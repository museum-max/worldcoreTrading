import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

export const TOTP_ISSUER = 'WORLCORE TRADE';
export const TOTP_DIGITS = 6;
export const TOTP_PERIOD = 30;
export const DEFAULT_HIGH_VALUE_THRESHOLD_USD = 10000;

export interface TotpEnrollmentDraft {
  secretBase32: string;
  otpauthUri: string;
  qrDataUrl: string;
  backupCodes: string[];
  backupCodeHashes: string[];
}

export function buildTotpInstance(
  secretBase32: string,
  accountLabel: string,
  issuer: string = TOTP_ISSUER
): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer,
    label: accountLabel || 'trader@worlcore.trade',
    algorithm: 'SHA1',
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secretBase32.replace(/\s+/g, '').toUpperCase()),
  });
}

export async function hashRecoveryCode(code: string): Promise<string> {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bytes = new TextEncoder().encode(normalized);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hex digest if SubtleCrypto is unavailable in non-secure test contexts
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateBackupCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const randomBytes = new Uint8Array(8);
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(randomBytes);
    } else {
      for (let j = 0; j < 8; j++) randomBytes[j] = Math.floor(Math.random() * 256);
    }
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[randomBytes[j] % alphabet.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export async function createTotpEnrollment(
  accountLabel: string,
  issuer: string = TOTP_ISSUER
): Promise<TotpEnrollmentDraft> {
  const secret = new OTPAuth.Secret({ size: 20 });
  const secretBase32 = secret.base32;
  const totp = buildTotpInstance(secretBase32, accountLabel, issuer);
  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: {
      dark: '#07090E',
      light: '#FFFFFF',
    },
  });

  const backupCodes = generateBackupCodes(8);
  const backupCodeHashes = await Promise.all(backupCodes.map((c) => hashRecoveryCode(c)));

  return {
    secretBase32,
    otpauthUri,
    qrDataUrl,
    backupCodes,
    backupCodeHashes,
  };
}

export function verifyTotpToken(
  secretBase32: string,
  rawToken: string,
  accountLabel: string = 'trader@worlcore.trade',
  issuer: string = TOTP_ISSUER
): boolean {
  const cleaned = rawToken.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) {
    return false;
  }
  try {
    const totp = buildTotpInstance(secretBase32, accountLabel, issuer);
    const delta = totp.validate({ token: cleaned, window: 1 });
    return delta !== null;
  } catch {
    return false;
  }
}

export async function verifyAndConsumeBackupCode(
  rawCode: string,
  existingHashes: string[] = []
): Promise<{ valid: boolean; remainingHashes: string[] }> {
  const cleaned = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 6 || existingHashes.length === 0) {
    return { valid: false, remainingHashes: existingHashes };
  }
  const candidateHash = await hashRecoveryCode(cleaned);
  const idx = existingHashes.indexOf(candidateHash);
  if (idx === -1) {
    return { valid: false, remainingHashes: existingHashes };
  }
  const remainingHashes = existingHashes.filter((_, i) => i !== idx);
  return { valid: true, remainingHashes };
}

export function getTotpSecondsRemaining(period: number = TOTP_PERIOD): number {
  const epochSeconds = Math.floor(Date.now() / 1000);
  return period - (epochSeconds % period);
}
