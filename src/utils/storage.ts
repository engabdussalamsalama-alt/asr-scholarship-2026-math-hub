import {
  ActiveExamSession,
  AppConfig,
  ExamResultRecord,
  StudentProfile,
  ThemeSettings,
} from '../types';
import { DEFAULT_CONFIG } from '../config/appConfig';

const KEYS = {
  PROFILE: 'asr_math_2026_profile',
  ACTIVE_EXAM: 'asr_math_2026_active_exam',
  RESULTS: 'asr_math_2026_results',
  PENDING_RESULTS: 'asr_math_2026_pending_results',
  MASTERED: 'asr_math_2026_mastered',
  BOOKMARKS: 'asr_math_2026_bookmarks',
  NOTES: 'asr_math_2026_notes',
  THEME: 'asr_math_2026_theme',
  CONFIG: 'asr_math_2026_config',
};

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'ডিভাইসের স্টোরেজ পূর্ণ হয়ে গেছে। অনুগ্রহ করে ব্রাউজারের কিছু ক্যাশ পরিষ্কার করুন।',
    };
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const localCache = {
  getProfile: (): StudentProfile | null => safeGet<StudentProfile | null>(KEYS.PROFILE, null),
  setProfile: (p: StudentProfile) => safeSet(KEYS.PROFILE, p),
  clearProfile: () => safeRemove(KEYS.PROFILE),

  getActiveExam: (): ActiveExamSession | null =>
    safeGet<ActiveExamSession | null>(KEYS.ACTIVE_EXAM, null),
  setActiveExam: (s: ActiveExamSession) => safeSet(KEYS.ACTIVE_EXAM, s),
  clearActiveExam: () => safeRemove(KEYS.ACTIVE_EXAM),

  getResults: (): ExamResultRecord[] => safeGet<ExamResultRecord[]>(KEYS.RESULTS, []),
  setResults: (r: ExamResultRecord[]) => safeSet(KEYS.RESULTS, r.slice(0, 50)),

  getPendingResults: (): ExamResultRecord[] =>
    safeGet<ExamResultRecord[]>(KEYS.PENDING_RESULTS, []),
  setPendingResults: (r: ExamResultRecord[]) => safeSet(KEYS.PENDING_RESULTS, r),

  getMasteredIds: (): string[] => safeGet<string[]>(KEYS.MASTERED, []),
  setMasteredIds: (ids: string[]) => safeSet(KEYS.MASTERED, Array.from(new Set(ids))),

  getBookmarkIds: (): string[] => safeGet<string[]>(KEYS.BOOKMARKS, []),
  setBookmarkIds: (ids: string[]) => safeSet(KEYS.BOOKMARKS, Array.from(new Set(ids))),

  getNotes: (): Record<string, string> => safeGet<Record<string, string>>(KEYS.NOTES, {}),
  setNotes: (notes: Record<string, string>) => safeSet(KEYS.NOTES, notes),

  getTheme: (): ThemeSettings =>
    safeGet<ThemeSettings>(KEYS.THEME, {
      mode: 'light',
      rainbowId: 'emerald',
      customColor: '#0f766e',
    }),
  setTheme: (t: ThemeSettings) => safeSet(KEYS.THEME, t),

  getConfig: (): AppConfig => {
    const saved = safeGet<AppConfig>(KEYS.CONFIG, DEFAULT_CONFIG);
    const ep = saved?.examPattern;
    if (
      ep &&
      ep.creativeKaMarks === '১' &&
      ep.creativeKhaMarks === '২' &&
      ep.creativeGaMarks === '৩'
    ) {
      const upgraded: AppConfig = {
        ...saved,
        examPattern: DEFAULT_CONFIG.examPattern,
      };
      safeSet(KEYS.CONFIG, upgraded);
      return upgraded;
    }
    return saved;
  },
  setConfig: (c: AppConfig) => safeSet(KEYS.CONFIG, c),

  clearStudentData: () => {
    safeRemove(KEYS.RESULTS);
    safeRemove(KEYS.MASTERED);
    safeRemove(KEYS.BOOKMARKS);
    safeRemove(KEYS.NOTES);
    safeRemove(KEYS.PENDING_RESULTS);
    safeRemove(KEYS.ACTIVE_EXAM);
    safeRemove(KEYS.PROFILE);
  },
};
