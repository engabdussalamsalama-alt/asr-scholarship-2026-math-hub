import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HelpCircle,
  Inbox,
  MessageCircle,
  Play,
  RefreshCw,
  Share2,
  Target,
} from 'lucide-react';
import { CHAPTERS } from '../data/chapters';
import {
  ALL_QUESTIONS,
  CREATIVE_QUESTIONS,
  FILL_QUESTIONS,
  MCQ_QUESTIONS,
  SHORT_QUESTIONS,
} from '../data/questions';
import {
  ActiveExamSession,
  AppConfig,
  AppView,
  ExamMode,
  ExamResultRecord,
  StudentProfile,
  ThemeSettings,
} from '../types';
import { toBengaliDigits } from '../utils/bengali';
import { ThemeCustomizer } from './ThemeCustomizer';

interface HomeScreenProps {
  profile: StudentProfile;
  config: AppConfig;
  isTeacher?: boolean;
  theme: ThemeSettings;
  onThemeChange: (next: ThemeSettings) => void;
  activeSession: ActiveExamSession | null;
  results: ExamResultRecord[];
  masteredIds: string[];
  wrongPoolIds: string[];
  onStartExam: (mode: ExamMode, title: string, questionIds: string[], durationMin: number, chapterId?: number, negMark?: boolean) => void;
  onResumeExam: () => void;
  onNavigate: (view: AppView) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  profile,
  config,
  isTeacher = false,
  theme,
  onThemeChange,
  activeSession,
  results,
  masteredIds,
  wrongPoolIds,
  onStartExam,
  onResumeExam,
  onNavigate,
}) => {
  const [fullDuration, setFullDuration] = useState(150);
  const [negMarking, setNegMarking] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const shareUrl = config.appUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const chapterCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const q of ALL_QUESTIONS) {
      map[q.chapterId] = (map[q.chapterId] || 0) + 1;
    }
    return map;
  }, []);

  const bestPercent = useMemo(() => {
    if (results.length === 0) return 0;
    return Math.max(...results.map((r) => r.percentage));
  }, [results]);

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setCopyFailed(false);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  const handleWhatsAppShare = () => {
    const text = `এ এস আর একাডেমি – ASR বৃত্তি পরীক্ষা ২০২৬ গণিত লার্নিং হাবে যুক্ত হয়ে পরীক্ষা দাও: ${shareUrl}`;
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Theme Customizer Bar */}
      <ThemeCustomizer theme={theme} onChange={onThemeChange} />

      {/* Teacher Mode Quick Bar */}
      {isTeacher && (
        <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-indigo-950 dark:text-indigo-100">
            শিক্ষক মোড সক্রিয় — শিক্ষার্থীদের হাতে লেখা খাতা দেখুন ও AI দিয়ে মূল্যায়ন করুন
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('teacher_inbox')}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2 text-sm font-bold"
            >
              <Inbox className="w-4 h-4" />
              খাতার ইনবক্স (AI)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('teacher_settings')}
              className="tap-target rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-indigo-900 dark:text-indigo-200"
            >
              শিক্ষক প্যানেল
            </button>
          </div>
        </div>
      )}

      {/* Teacher Mode Warning if config.appUrl is empty */}
      {isTeacher && !config.appUrl.trim() && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-amber-950 dark:text-amber-100">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>পাবলিশ করার পর অ্যাপ লিংক সেটিংসে বসাও।</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('teacher_settings')}
            className="tap-target rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-sm font-bold"
          >
            সেটিংসে যান
          </button>
        </div>
      )}

      {/* Resume Active Exam Alert */}
      {activeSession && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-amber-950 dark:text-amber-100">
              তোমার একটি অসমাপ্ত পরীক্ষা সংরক্ষিত আছে: {activeSession.title}
            </h2>
            <p className="text-sm text-amber-800 dark:text-amber-200">
              উত্তর ও টাইমার অক্ষত রয়েছে। এখান থেকেই আবার শুরু করতে পারো।
            </p>
          </div>
          <button
            type="button"
            onClick={onResumeExam}
            className="tap-target inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-6 py-3 font-bold text-sm shadow-sm"
          >
            <Play className="w-4 h-4" />
            পরীক্ষা চালিয়ে যান
          </button>
        </div>
      )}

      {/* Hero Greeting + Primary Full Mock Test Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="lg:col-span-7 rounded-3xl p-6 sm:p-8 text-white shadow-md flex flex-col justify-between"
          style={{ background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-strong) 100%)' }}
        >
          <div className="space-y-3">
            <p className="text-sm font-semibold text-white/90">
              স্বাগতম, {profile.name} {profile.school ? `· ${profile.school}` : ''}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-balance">
              পূর্ণাঙ্গ বৃত্তি গণিত অনুশীলন (১৪০টি প্রশ্ন)
            </h1>
            <p className="text-base text-white/95 max-w-xl">
              পাঠ্যবইভিত্তিক ৫০টি MCQ, ৪০টি শূন্যস্থান, ৩০টি সংক্ষিপ্ত ও ২০টি সৃজনশীল প্রশ্ন একসাথে পরীক্ষা দিয়ে নিজের প্রস্তুতি যাচাই করো।
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-white/20 space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2 font-semibold">
                <Clock className="w-4 h-4" />
                <span>সময়:</span>
                <select
                  value={fullDuration}
                  onChange={(e) => setFullDuration(Number(e.target.value))}
                  className="rounded-lg bg-white/15 border border-white/30 px-3 py-1.5 text-white font-bold focus:outline-none"
                >
                  {[60, 90, 120, 150, 180].map((m) => (
                    <option key={m} value={m} className="text-slate-900">
                      {toBengaliDigits(m)} মিনিট
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={negMarking}
                  onChange={(e) => setNegMarking(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-400"
                />
                <span>ভুল MCQ-তে নেগেটিভ মার্ক (-০.২৫)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onStartExam(
                    'full_mock',
                    'পূর্ণাঙ্গ মক টেস্ট (১৪০ প্রশ্ন)',
                    ALL_QUESTIONS.map((q) => q.id),
                    fullDuration,
                    0,
                    negMarking
                  )
                }
                className="tap-target inline-flex items-center gap-2 rounded-2xl bg-white text-slate-900 hover:bg-slate-100 px-6 py-3.5 font-bold text-base shadow-sm transition-colors"
              >
                <Play className="w-5 h-5" />
                ফুল মক টেস্ট শুরু করো
              </button>

              <button
                type="button"
                onClick={handleCopyShare}
                className="tap-target inline-flex items-center gap-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/30 text-white px-4 py-3 font-semibold text-sm"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedLink ? 'লিংক কপি হয়েছে' : 'লিংক কপি'}
              </button>

              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="tap-target inline-flex items-center gap-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/30 text-white px-4 py-3 font-semibold text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                হোয়াটসঅ্যাপে শেয়ার
              </button>
            </div>

            {copyFailed && (
              <div className="rounded-xl bg-black/25 border border-white/30 p-3 space-y-1.5 text-sm text-white">
                <p className="font-bold">লিংক কপি হয়নি, নিচের লিংকটি চেপে ধরে কপি করো:</p>
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  className="w-full rounded-lg bg-white text-slate-900 px-3 py-2 text-sm font-medium select-all"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right KPI + Wrong Revision Summary */}
        <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">মোট পরীক্ষা</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {toBengaliDigits(results.length)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">সর্বোচ্চ স্কোর</p>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {toBengaliDigits(bestPercent)}%
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">আয়ত্ত হয়েছে</p>
              <p className="text-2xl font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-1">
                {toBengaliDigits(masteredIds.length)}/{toBengaliDigits(wrongPoolIds.length + masteredIds.length)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex-1 flex flex-col justify-between space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-amber-600" />
                ভুল-সংশোধন মোড ও নোটবুক
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                যেসব প্রশ্নে আগে ভুল হয়েছে ({toBengaliDigits(wrongPoolIds.length)}টি বাকি), সেগুলো আবার চর্চা করে &quot;আয়ত্ত&quot; তালিকায় নিয়ে আসো।
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  if (wrongPoolIds.length > 0) {
                    onStartExam(
                      'wrong_revision',
                      'ভুল-সংশোধন অনুশীলন',
                      wrongPoolIds,
                      Math.max(15, wrongPoolIds.length * 2),
                      0,
                      false
                    );
                  } else {
                    onNavigate('revision');
                  }
                }}
                className="tap-target flex-1 rounded-xl px-4 py-2.5 font-bold text-sm shadow-sm"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                {wrongPoolIds.length > 0 ? 'ভুলগুলো আবার অনুশীলন করো' : 'ভুল রিভিশন পাতা দেখো'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notebook')}
                className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 font-bold text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                আমার নোটবুক
              </button>
            </div>
          </div>

          {/* Handwritten Notebook Submission CTA Card */}
          <div className="rounded-2xl bg-gradient-to-br from-rose-600 to-pink-700 p-5 text-white shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                <Camera className="w-5 h-5 shrink-0" />
                হাতে লেখা খাতা জমা ও লাল কালির মূল্যায়ন
              </h2>
              <p className="text-xs sm:text-sm text-white/95">
                খাতায় অঙ্ক কষে ছবি তুলে জমা দাও — শিক্ষকের নম্বর ও পরামর্শ পাবে।
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('my_notebooks')}
              className="tap-target rounded-xl bg-white text-rose-700 hover:bg-rose-50 px-4 py-2.5 text-sm font-bold shrink-0"
            >
              আমার খাতা / জমা দাও
            </button>
          </div>
        </div>
      </section>

      {/* Section-wise Exams (4 Cards) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            বিভাগভিত্তিক পরীক্ষা
          </h2>
          <span className="text-sm text-slate-500 dark:text-slate-400">৪টি আলাদা বিভাগ</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              mode: 'section_mcq' as ExamMode,
              title: 'বহুনির্বাচনি (MCQ)',
              count: MCQ_QUESTIONS.length,
              time: 40,
              desc: '৫০টি দ্রুত উত্তর যাচাইযোগ্য প্রশ্ন',
              ids: MCQ_QUESTIONS.map((q) => q.id),
              gradient: 'from-violet-600 to-indigo-600',
            },
            {
              mode: 'section_fill' as ExamMode,
              title: 'শূন্যস্থান পূরণ',
              count: FILL_QUESTIONS.length,
              time: 35,
              desc: '৪০টি গাণিতিক সম্পর্ক ও একক প্রশ্ন',
              ids: FILL_QUESTIONS.map((q) => q.id),
              gradient: 'from-sky-700 to-cyan-800',
            },
            {
              mode: 'section_short' as ExamMode,
              title: 'সংক্ষিপ্ত উত্তর প্রশ্ন',
              count: SHORT_QUESTIONS.length,
              time: 45,
              desc: '৩০টি সংজ্ঞা ও মূল ধারণাভিত্তিক প্রশ্ন',
              ids: SHORT_QUESTIONS.map((q) => q.id),
              gradient: 'from-emerald-600 to-teal-600',
            },
            {
              mode: 'section_creative' as ExamMode,
              title: 'সৃজনশীল (ক, খ, গ)',
              count: CREATIVE_QUESTIONS.length,
              time: 90,
              desc: '২০টি উদ্দীপকসহ ধাপে ধাপে সমাধানের প্রশ্ন',
              ids: CREATIVE_QUESTIONS.map((q) => q.id),
              gradient: 'from-orange-600 to-rose-700',
            },
          ].map((sec) => (
            <button
              key={sec.mode}
              type="button"
              onClick={() => onStartExam(sec.mode, sec.title, sec.ids, sec.time, 0, false)}
              className={`text-left rounded-2xl p-5 text-white bg-gradient-to-br ${sec.gradient} shadow-sm hover:scale-[1.01] transition-transform flex flex-col justify-between min-h-[168px]`}
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {toBengaliDigits(sec.count)}টি প্রশ্ন · {toBengaliDigits(sec.time)} মিনিট
                </p>
                <h3 className="text-xl font-bold mt-1">{sec.title}</h3>
                <p className="text-sm text-white mt-1.5">{sec.desc}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-bold mt-4 text-white">
                <Target className="w-4 h-4" />
                পরীক্ষা শুরু করো
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 10 Chapter Cards with 10 Distinct Gradients */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            অধ্যায়ভিত্তিক অনুশীলন (১০টি অধ্যায়)
          </h2>
          <span className="text-sm text-slate-500 dark:text-slate-400">প্রতিটি অধ্যায়ে সব ধরনের প্রশ্ন</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {CHAPTERS.map((ch) => {
            const qList = ALL_QUESTIONS.filter((q) => q.chapterId === ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() =>
                  onStartExam(
                    'chapter_practice',
                    ch.name,
                    qList.map((q) => q.id),
                    Math.max(20, qList.length * 2),
                    ch.id,
                    false
                  )
                }
                className={`text-left rounded-2xl p-5 text-white bg-gradient-to-br ${ch.gradientClass} shadow-sm hover:scale-[1.015] transition-transform flex flex-col justify-between min-h-[180px]`}
              >
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-white">
                    {toBengaliDigits(chapterCounts[ch.id] || 0)}টি প্রশ্ন
                  </p>
                  <h3 className="text-lg font-bold leading-snug text-white">{ch.name}</h3>
                  <p className="text-sm text-white leading-relaxed">{ch.description}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-bold mt-4 bg-black/25 text-white rounded-lg px-3 py-1.5 w-fit">
                  <BookOpen className="w-4 h-4" />
                  অনুশীলন শুরু
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Past Attempts Quick List + How to Use 6 Steps */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* How to Use 6 Colorful Steps */}
        <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <HelpCircle className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              কীভাবে ব্যবহার করবে? (৭টি সহজ ধাপ)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="text-sm font-bold hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              বিস্তারিত দেখো
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {[
              { step: '১', title: 'লিংক খোলা', desc: 'মোবাইল বা কম্পিউটারে ASR হাব লিংক খোলো।' },
              { step: '২', title: 'নিবন্ধন', desc: 'নাম, মোবাইল ও অভিভাবকের সম্মতি দিয়ে ঢোকো।' },
              { step: '৩', title: 'পরীক্ষা বাছা', desc: 'ফুল মক, বিভাগ বা অধ্যায় পছন্দ করো।' },
              { step: '৪', title: 'উত্তর দেওয়া', desc: 'সব প্রশ্ন সমাধান করে প্রয়োজনে "পরে দেখব" দাও।' },
              { step: '৫', title: 'জমা দেওয়া', desc: 'সব শেষে জমা দিয়ে সৃজনশীল উত্তর মেলাও।' },
              { step: '৬', title: 'খাতা জমা দাও', desc: 'হাতে লেখা খাতার ছবি দিলে শিক্ষক নম্বর ও মন্তব্য দেবেন।' },
              { step: '৭', title: 'রেজাল্ট, রিভিশন ও গ্রুপ', desc: 'দুর্বল অধ্যায় সংশোধন করো এবং ষষ্ঠ শ্রেণির ASR গ্রুপে যুক্ত হও।' },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-1"
              >
                <p className="text-xs font-bold" style={{ color: 'var(--accent)' }}>
                  ধাপ {item.step}
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Results */}
        <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              সাম্প্রতিক ফলাফল
            </h2>
            {results.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('result')}
                className="text-sm font-bold hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                সবশেষ রিপোর্ট
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-6 text-center text-sm text-slate-600 dark:text-slate-300 space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-slate-400" />
              <p>তুমি এখনো কোনো পরীক্ষা দাওনি। উপরের যেকোনো একটি অধ্যায় বা মক টেস্ট শুরু করো!</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[280px] overflow-y-auto">
              {results.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {r.examTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      নম্বর: {toBengaliDigits(r.obtainedMarks)}/{toBengaliDigits(r.totalMarks)} · {r.grade}
                    </p>
                  </div>
                  <span className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    {toBengaliDigits(r.percentage)}%
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Share Public Link Block */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">বন্ধুদের সাথে শেয়ার করো</span>
              <button
                type="button"
                onClick={handleCopyShare}
                className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 hover:underline shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                {copiedLink ? 'কপি হয়েছে' : 'লিংক কপি'}
              </button>
            </div>
            {copyFailed && (
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-2.5 space-y-1 text-xs text-slate-800 dark:text-slate-200">
                <p className="font-bold">লিংক কপি হয়নি, নিচের লিংকটি চেপে ধরে কপি করো:</p>
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs select-all"
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
