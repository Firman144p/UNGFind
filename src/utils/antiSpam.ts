// Shared client-side anti-spam & anti-bot helpers for UNG Find.
// These provide instant user-friendly feedback and pair with server-side
// PostgreSQL triggers in supabase/migrations/0014_anti_spam_protection.sql.

export const SPAM_LIMITS = {
  MIN_REPORT_FILL_MS: 3500,
  MIN_CLAIM_FILL_MS: 2500,
  MAX_REPORTS_PER_WINDOW: 3,
  REPORT_WINDOW_MS: 10 * 60 * 1000,
  MAX_CLAIMS_PER_WINDOW: 5,
  CLAIM_WINDOW_MS: 10 * 60 * 1000,
  MIN_CHAT_INTERVAL_MS: 2000,
  MIN_COMMENT_INTERVAL_MS: 3000,
} as const;

const SPAM_KEYWORD_PATTERN =
  /\b(slot\s*gacor|judi\s*online|judol|maxwin|rtp\s*live|situs\s*slot|togel|scatter\s*hitam|pinjol|deposit\s*pulsa|bo\s*terpercaya|zeus\s*slot|pragmatic\s*play)\b/i;

const SPAM_URL_PATTERN = /(https?:\/\/|www\.|bit\.ly\/|tinyurl\.com\/|t\.me\/)/i;

const REPEATED_CHAR_PATTERN = /(.)\1{9,}/;

export function validateNoSpamText(
  text: string,
  fieldLabel: string,
  options?: { allowUrls?: boolean }
): string | null {
  const clean = text.trim();
  if (!clean) return null;

  if (REPEATED_CHAR_PATTERN.test(clean)) {
    return `${fieldLabel} terdeteksi mengandung karakter berulang berlebihan. Mohon tulis informasi yang jelas.`;
  }

  if (SPAM_KEYWORD_PATTERN.test(clean)) {
    return `${fieldLabel} mengandung kata yang tidak diizinkan (indikasi spam atau promosi).`;
  }

  if (!options?.allowUrls && SPAM_URL_PATTERN.test(clean)) {
    return `${fieldLabel} tidak boleh berisi tautan/link eksternal untuk mencegah spam dan phishing.`;
  }

  if (clean.length >= 4 && !/[a-zA-Z0-9]{2,}/.test(clean)) {
    return `${fieldLabel} tidak valid. Mohon gunakan huruf atau angka yang jelas.`;
  }

  return null;
}

export function isTooFastSubmission(startedAtMs: number, minFillMs: number): boolean {
  return Date.now() - startedAtMs < minFillMs;
}

function getRateLimitKey(bucket: string): string {
  return `ungfind_rl_${bucket}`;
}

function readTimestamps(bucket: string, windowMs: number): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getRateLimitKey(bucket));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - windowMs;
    return parsed.filter((t): t is number => typeof t === 'number' && t > cutoff);
  } catch {
    return [];
  }
}

export function checkClientRateLimit(
  bucket: string,
  maxCount: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const recent = readTimestamps(bucket, windowMs);
  if (recent.length < maxCount) {
    return { allowed: true, retryAfterSec: 0 };
  }
  const oldest = Math.min(...recent);
  const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - Date.now()) / 1000));
  return { allowed: false, retryAfterSec };
}

export function recordClientRateLimitEvent(bucket: string, windowMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    const recent = readTimestamps(bucket, windowMs);
    recent.push(Date.now());
    window.localStorage.setItem(getRateLimitKey(bucket), JSON.stringify(recent.slice(-20)));
  } catch {
    // Ignore storage quota errors; server-side triggers still enforce limits.
  }
}

export function formatRetryWait(seconds: number): string {
  if (seconds < 60) return `${seconds} detik`;
  const mins = Math.ceil(seconds / 60);
  return `${mins} menit`;
}
