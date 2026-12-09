const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const EN_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function toBengaliDigits(input: string | number): string {
  const str = String(input);
  return str.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function toEnglishDigits(input: string): string {
  let out = input;
  for (let i = 0; i < BN_DIGITS.length; i++) {
    out = out.split(BN_DIGITS[i]).join(EN_DIGITS[i]);
  }
  return out;
}

export function normalizeText(input: string): string {
  return toEnglishDigits(input)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[।,]/g, '')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*×\s*/g, '×')
    .replace(/\s*\*\s*/g, '×')
    .toLowerCase();
}

export function tryParseFractionOrDecimal(raw: string): number | null {
  const cleaned = toEnglishDigits(raw)
    .trim()
    .replace(/,/g, '')
    .replace(/(টাকা|জন|টি|মি\.?|মিটার|সেমি|সেন্টিমিটার|লিটার|মিলি|মিলিলিটার|কেজি|গ্রাম|ঘণ্টা|মিনিট|বছর|ডিগ্রি|°|বর্গমিটার|অংশ|ডজন|ডেকালিটার)$/g, '')
    .trim();

  // Mixed fraction e.g. "1 1/2"
  const mixedMatch = cleaned.match(/^(-?\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den !== 0) {
      return whole >= 0 ? whole + num / den : whole - num / den;
    }
  }

  // Simple fraction e.g. "1/2"
  const fracMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (den !== 0) return num / den;
  }

  // Plain decimal / integer
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  return null;
}

export function isFillAnswerCorrect(userRaw: string, acceptedAnswers: string[]): boolean {
  const userTrimmed = userRaw.trim();
  if (!userTrimmed) return false;

  const normUser = normalizeText(userTrimmed);
  for (const ans of acceptedAnswers) {
    if (normUser === normalizeText(ans)) {
      return true;
    }
  }

  const userNum = tryParseFractionOrDecimal(userTrimmed);
  if (userNum !== null) {
    for (const ans of acceptedAnswers) {
      const ansNum = tryParseFractionOrDecimal(ans);
      if (ansNum !== null && Math.abs(userNum - ansNum) < 1e-6) {
        return true;
      }
    }
  }

  return false;
}

export function formatTimerBengali(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (v: number) => toBengaliDigits(String(v).padStart(2, '0'));
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDateBengali(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('bn-BD', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return toBengaliDigits(iso.slice(0, 10));
  }
}

export function validateBdMobile(raw: string): { valid: boolean; normalized: string } {
  const english = toEnglishDigits(raw).replace(/[\s-]/g, '');
  const valid = /^01[3-9][0-9]{8}$/.test(english);
  return { valid, normalized: english };
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic 64-hex hash if crypto.subtle unavailable in non-HTTPS test context
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4);
  return part.slice(0, 64);
}
