import React, { useMemo } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Printer,
  RefreshCw,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { ASR_LOGO_PATH } from '../config/appConfig';
import { CHAPTER_MAP } from '../data/chapters';
import { AppConfig, AppView, ExamResultRecord, StudentProfile } from '../types';
import { formatDateBengali, formatTimerBengali, toBengaliDigits } from '../utils/bengali';
import { generateImprovementAdvice } from '../utils/evaluation';

interface ResultDashboardProps {
  result: ExamResultRecord | null;
  allResults: ExamResultRecord[];
  profile: StudentProfile;
  config: AppConfig;
  onNavigate: (view: AppView) => void;
  onStartWrongDrill: () => void;
}

export const ResultDashboard: React.FC<ResultDashboardProps> = ({
  result,
  allResults,
  profile,
  config,
  onNavigate,
  onStartWrongDrill,
}) => {
  const advice = useMemo(() => {
    if (!result) return null;
    return generateImprovementAdvice(result, allResults);
  }, [result, allResults]);

  if (!result || !advice) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="text-lg font-bold text-slate-800 dark:text-slate-100">
          এখনো কোনো পরীক্ষার ফলাফল নেই।
        </p>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="tap-target rounded-xl px-6 py-3 font-bold text-sm"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-contrast)',
          }}
        >
          হোমে ফিরে পরীক্ষা শুরু করো
        </button>
      </div>
    );
  }

  const chapterList = Object.values(result.chapterScores).sort(
    (a, b) => a.chapterId - b.chapterId
  );
  const sectionList = Object.values(result.sectionScores);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Top Action Buttons (Hidden on Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          হোমে ফিরে যান
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {result.wrongQuestionIds.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('revision')}
                className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-sm font-bold text-amber-800 dark:text-amber-200"
              >
                <BookOpen className="w-4 h-4" />
                ভুলগুলো দেখো ({toBengaliDigits(result.wrongQuestionIds.length)})
              </button>
              <button
                type="button"
                onClick={onStartWrongDrill}
                className="tap-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold text-white bg-amber-600 hover:bg-amber-700"
              >
                <RefreshCw className="w-4 h-4" />
                ভুল-সংশোধন শুরু
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="tap-target inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold shadow-sm"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Printer className="w-4 h-4" />
            রিপোর্ট কার্ড প্রিন্ট / PDF
          </button>
        </div>
      </div>

      {/* Printable Report Card Header */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm print-only-card space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <img
              src={ASR_LOGO_PATH}
              alt="এ এস আর একাডেমি"
              className="w-16 h-16 rounded-2xl object-contain bg-slate-50 dark:bg-slate-800 p-1"
              referrerPolicy="no-referrer"
            />
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                এ এস আর একাডেমি (ASR Academy) · প্রগতি রিপোর্ট কার্ড
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                {result.examTitle}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                শিক্ষার্থী: <strong>{result.studentName}</strong> · মোবাইল:{' '}
                <span className="tabular-nums">{toBengaliDigits(result.studentMobile)}</span>
                {profile.school ? ` · ${profile.school}` : ''}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p>{formatDateBengali(result.createdAtIso)}</p>
            {result.pendingSync && (
              <p className="text-amber-600 dark:text-amber-400 font-bold">
                অফলাইন সংরক্ষিত (অনলাইন হলে সিঙ্ক হবে)
              </p>
            )}
          </div>
        </div>

        {/* Score KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl p-4 text-white" style={{ backgroundColor: 'var(--accent)' }}>
            <p className="text-xs font-semibold text-white/90">মোট প্রাপ্ত নম্বর</p>
            <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-1">
              {toBengaliDigits(result.obtainedMarks)} / {toBengaliDigits(result.totalMarks)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">শতকরা ও গ্রেড</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {toBengaliDigits(result.percentage)}%
            </p>
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{result.grade}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">উত্তরের হিসাব</p>
            <div className="mt-1 space-y-0.5 text-sm font-bold">
              <p className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> সঠিক: {toBengaliDigits(result.correctCount)}
              </p>
              <p className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                <XCircle className="w-4 h-4" /> ভুল: {toBengaliDigits(result.wrongCount)} · বাদ:{' '}
                {toBengaliDigits(result.unansweredCount)}
              </p>
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">ব্যয়িত সময়</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1 flex items-center gap-1.5">
              <Clock className="w-5 h-5 text-slate-500" />
              {formatTimerBengali(result.durationSeconds)}
            </p>
          </div>
        </div>

        {/* Section-wise Breakdown */}
        {sectionList.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              বিভাগভিত্তিক স্কোর
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-bold">বিভাগ</th>
                    <th className="py-2.5 px-3 font-bold tabular-nums">প্রশ্ন</th>
                    <th className="py-2.5 px-3 font-bold tabular-nums">সঠিক</th>
                    <th className="py-2.5 px-3 font-bold tabular-nums">আংশিক</th>
                    <th className="py-2.5 px-3 font-bold tabular-nums">ভুল / বাকি</th>
                    <th className="py-2.5 pl-3 font-bold tabular-nums text-right">প্রাপ্ত নম্বর</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sectionList.map((sec) => (
                    <tr key={sec.label} className="text-slate-800 dark:text-slate-200">
                      <td className="py-3 pr-4 font-bold">{sec.label}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(sec.totalCount)}</td>
                      <td className="py-3 px-3 tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {toBengaliDigits(sec.correctCount)}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                        {toBengaliDigits(sec.partialCount)}
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        {toBengaliDigits(sec.wrongCount)} / {toBengaliDigits(sec.unansweredCount)}
                      </td>
                      <td className="py-3 pl-3 tabular-nums font-bold text-right">
                        {toBengaliDigits(Math.max(0, Number(sec.obtainedMarks.toFixed(2))))} /{' '}
                        {toBengaliDigits(sec.totalMarks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Chapter-wise Colorful Accuracy Bar Chart */}
        {chapterList.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              অধ্যায়ভিত্তিক নির্ভুলতা (রঙিন বার চার্ট)
            </h2>
            <div className="space-y-3">
              {chapterList.map((ch) => {
                const info = CHAPTER_MAP[ch.chapterId];
                return (
                  <div key={ch.chapterId} className="space-y-1">
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span className="text-slate-800 dark:text-slate-200">
                        {info?.name || ch.chapterName}
                      </span>
                      <span className="tabular-nums text-slate-700 dark:text-slate-300">
                        {toBengaliDigits(ch.accuracyPercent)}% ({toBengaliDigits(ch.obtainedMarks)}/
                        {toBengaliDigits(ch.totalMarks)})
                      </span>
                    </div>
                    <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${
                          info?.gradientClass || 'from-emerald-500 to-teal-600'
                        }`}
                        style={{ width: `${Math.max(4, ch.accuracyPercent)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Personalized Rule-Based Improvement Advice */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6 print-only-card">
        <div className="flex items-center gap-2.5">
          <TrendingUp className="w-6 h-6" style={{ color: 'var(--accent)' }} />
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            তোমার উন্নতির পরামর্শ ও বিশ্লেষণ
          </h2>
        </div>

        {/* Comparison & Error Pattern */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-1.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ভুলের ধরন বিশ্লেষণ
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {advice.errorTypeSummary}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-1.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              আগের চেষ্টার সঙ্গে তুলনা
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {advice.previousComparison}
            </p>
          </div>
        </div>

        {/* Strong Chapters Praise */}
        {advice.strongChapters.length > 0 && (
          <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2">
            <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <Award className="w-4 h-4" />
              শক্তিশালী অধ্যায়সমূহ (অভিনন্দন!)
            </h3>
            <p className="text-sm text-emerald-800 dark:text-emerald-300">
              তুমি অসাধারণ দক্ষতা দেখিয়েছ:{' '}
              {advice.strongChapters
                .map((c) => `${c.name} (${toBengaliDigits(c.accuracy)}%)`)
                .join(' · ')}
            </p>
          </div>
        )}

        {/* Weak Chapters (< 50%) Advice */}
        {advice.weakChapters.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-base font-bold text-rose-700 dark:text-rose-400">
              বিশেষ মনোযোগ প্রয়োজন (৫০%-এর নিচে থাকা অধ্যায়):
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {advice.weakChapters.map((wc) => (
                <div
                  key={wc.chapterId}
                  className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-4 space-y-1.5"
                >
                  <p className="text-sm font-bold text-rose-900 dark:text-rose-200">
                    {wc.name} — {toBengaliDigits(wc.accuracy)}%
                  </p>
                  <p className="text-sm text-rose-800 dark:text-rose-300 leading-relaxed">
                    {wc.tip}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 7-Day Study Routine */}
        <div className="space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            ৭ দিনের অনুশীলন-রুটিন
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {advice.sevenDayRoutine.map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm text-slate-800 dark:text-slate-200"
              >
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Class 6 ASR Group Invitation Card */}
      {(config.class6WhatsappLink || config.class6FacebookGroupLink) && (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ষষ্ঠ শ্রেণিতেও এ এস আর একাডেমির সঙ্গে থাকো
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {profile.class6Interest
                ? 'তুমি নিবন্ধনের সময় ষষ্ঠ শ্রেণির গ্রুপে যুক্ত হওয়ার আগ্রহ জানিয়েছিলে। নিচের লিংকে যুক্ত হতে পারো:'
                : 'ষষ্ঠ শ্রেণির গণিত ও পরবর্তী প্রস্তুতির আপডেট পেতে এ এস আর একাডেমির অফিসিয়াল গ্রুপে যুক্ত হও:'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {config.class6WhatsappLink && (
              <a
                href={config.class6WhatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="tap-target inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-sm font-bold"
              >
                WhatsApp গ্রুপ
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
            {config.class6FacebookGroupLink && (
              <a
                href={config.class6FacebookGroupLink}
                target="_blank"
                rel="noopener noreferrer"
                className="tap-target inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-bold"
              >
                Facebook পেজ / গ্রুপ
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
