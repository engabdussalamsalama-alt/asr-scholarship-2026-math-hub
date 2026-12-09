import { AppConfig, RainbowThemeId } from '../types';

export const ASR_LOGO_PATH = '/assets/aistudio/asracademy_logo_533c4c96.png';

export const DEFAULT_CONFIG: AppConfig = {
  appTitle: 'ASR বৃত্তি পরীক্ষা ২০২৬ – গণিত লার্নিং হাব',
  appUrl: typeof window !== 'undefined' ? window.location.origin : '',
  teacherEmails: ['engabdussalam.salama@gmail.com'],
  facebookPages: [
    { name: 'এ এস আর একাডেমি (ASR Academy)', url: 'https://www.facebook.com/asracademybd' },
    { name: 'প্রকৌশলী আব্দুস সালাম', url: 'https://www.facebook.com/engabdussalam.salam' },
    { name: 'ফেসবুক পেজ ৩ (ঐচ্ছিক)', url: '' },
    { name: 'ফেসবুক পেজ ৪ (ঐচ্ছিক)', url: '' },
  ],
  youtubeChannels: [
    { name: 'ASR Academy YouTube', url: 'https://www.youtube.com/@asracademybd' },
    { name: 'Eng. Abdus Salam YouTube', url: 'https://www.youtube.com/@engabdussalam' },
  ],
  class6WhatsappLink: '',
  class6FacebookGroupLink: 'https://www.facebook.com/asracademybd',
  examPattern: {
    subject: 'গণিত',
    totalMarks: '১০০',
    durationMinutes: '১৫০',
    mcqCount: '১০',
    mcqMarksEach: '১',
    fillCount: '১০',
    fillMarksEach: '১',
    shortCount: '১৬',
    shortMarksEach: '১',
    creativeCount: '৮',
    creativeKaMarks: '২',
    creativeKhaMarks: '৩',
    creativeGaMarks: '৩',
    otherSectionsNote:
      'প্রাথমিক বৃত্তি পরীক্ষা ২০২৬ (অনুমোদিত কাঠামো): ১. বহুনির্বাচনি (১০×১=১০), ২. শূন্যস্থান পূরণ (১০×১=১০), ৩. সংক্ষিপ্ত উত্তর (১৬×১=১৬), ৪–১১ নং (প্রতিটির মান ৮, ৮×৮=৬৪): ৪. চার প্রক্রিয়া (৮), ৫. লসাগু ও গসাগু (৮), ৬. সাধারণ/দশমিক ভগ্নাংশ (৮), ৭. শতকরা (৮), ৮. গড় (৮), ৯. পরিমাপ (৮), ১০. জ্যামিতি—চিত্র অঙ্কন ও বৈশিষ্ট্য (৮), ১১. উপাত্ত বিন্যস্তকরণ (৮)। বি.দ্র.: ৪–৯ নং প্রশ্নে সমাধান না দেখিয়ে শুধু উত্তর লিখলে কোনো নম্বর পাওয়া যাবে না; সমস্যা এককভাবে অথবা ক+খ / ক+খ+গ (মোট ৮) অংশে থাকতে পারে।',
  },
};

export interface RainbowThemePreset {
  id: Exclude<RainbowThemeId, 'custom'>;
  label: string;
  accent: string;
  strong: string;
  soft: string;
  softText: string;
  contrast: string;
}

export const RAINBOW_THEMES: RainbowThemePreset[] = [
  {
    id: 'violet',
    label: 'বেগুনি',
    accent: '#7c3aed',
    strong: '#6d28d9',
    soft: '#ede9fe',
    softText: '#5b21b6',
    contrast: '#ffffff',
  },
  {
    id: 'indigo',
    label: 'নীল',
    accent: '#4338ca',
    strong: '#3730a3',
    soft: '#e0e7ff',
    softText: '#312e81',
    contrast: '#ffffff',
  },
  {
    id: 'sky',
    label: 'আসমানি',
    accent: '#0284c7',
    strong: '#0369a1',
    soft: '#e0f2fe',
    softText: '#075985',
    contrast: '#ffffff',
  },
  {
    id: 'emerald',
    label: 'সবুজ',
    accent: '#0f766e',
    strong: '#115e59',
    soft: '#ccfbf1',
    softText: '#134e4a',
    contrast: '#ffffff',
  },
  {
    id: 'amber',
    label: 'হলুদ',
    accent: '#b45309',
    strong: '#92400e',
    soft: '#fef3c7',
    softText: '#78350f',
    contrast: '#ffffff',
  },
  {
    id: 'orange',
    label: 'কমলা',
    accent: '#ea580c',
    strong: '#c2410c',
    soft: '#ffedd5',
    softText: '#9a3412',
    contrast: '#ffffff',
  },
  {
    id: 'rose',
    label: 'লাল',
    accent: '#e11d48',
    strong: '#be123c',
    soft: '#ffe4e6',
    softText: '#9f1239',
    contrast: '#ffffff',
  },
];

export function isExamPatternComplete(pattern: AppConfig['examPattern']): boolean {
  return Boolean(
    pattern.totalMarks.trim() &&
      pattern.durationMinutes.trim() &&
      pattern.mcqCount.trim() &&
      pattern.mcqMarksEach.trim() &&
      pattern.creativeCount.trim() &&
      pattern.creativeKaMarks.trim() &&
      pattern.creativeKhaMarks.trim() &&
      pattern.creativeGaMarks.trim()
  );
}
