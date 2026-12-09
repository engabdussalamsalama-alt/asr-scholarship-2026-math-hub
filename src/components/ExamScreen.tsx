import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Send,
} from 'lucide-react';
import { CHAPTER_MAP } from '../data/chapters';
import { QUESTION_MAP } from '../data/questions';
import {
  ActiveExamSession,
  CreativeQuestion,
  ExamPatternConfig,
  ExamResultRecord,
  SelfMark,
  ShortQuestion,
  StudentAnswerEntry,
  StudentProfile,
} from '../types';
import { formatTimerBengali, toBengaliDigits } from '../utils/bengali';
import {
  autoSuggestCreativeSubMark,
  evaluateExamSession,
  getCreativeMarksFromPattern,
} from '../utils/evaluation';
import { MathText } from './MathText';

interface ExamScreenProps {
  session: ActiveExamSession;
  profile: StudentProfile;
  examPattern: ExamPatternConfig;
  onUpdateSession: (next: ActiveExamSession) => void;
  onCompleteExam: (result: ExamResultRecord) => void;
  onExitExam: () => void;
}

const MCQ_LABELS = ['ক', 'খ', 'গ', 'ঘ'] as const;

export const ExamScreen: React.FC<ExamScreenProps> = ({
  session,
  profile,
  examPattern,
  onUpdateSession,
  onCompleteExam,
  onExitExam,
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selfEvalStep, setSelfEvalStep] = useState(false);
  const [timeExpiredNotice, setTimeExpiredNotice] = useState(false);

  const questions = useMemo(
    () => session.questionIds.map((id) => QUESTION_MAP[id]).filter(Boolean),
    [session.questionIds]
  );

  const currentQ = questions[session.currentIndex] || questions[0];
  const creativeMarks = useMemo(() => getCreativeMarksFromPattern(examPattern), [examPattern]);

  const subjectiveQuestions = useMemo(
    () =>
      questions.filter(
        (q): q is ShortQuestion | CreativeQuestion =>
          q.type === 'short' || q.type === 'creative'
      ),
    [questions]
  );

  // Countdown Timer (persisted via session updates)
  useEffect(() => {
    if (selfEvalStep) return;
    if (session.remainingSeconds <= 0) {
      setTimeExpiredNotice(true);
      if (subjectiveQuestions.length > 0) {
        setSelfEvalStep(true);
      } else {
        const result = evaluateExamSession(session, profile, examPattern);
        onCompleteExam(result);
      }
      return;
    }
    const timer = setInterval(() => {
      onUpdateSession({
        ...session,
        remainingSeconds: Math.max(0, session.remainingSeconds - 1),
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [session, selfEvalStep, subjectiveQuestions.length, profile, examPattern, onUpdateSession, onCompleteExam]);

  const currentEntry: StudentAnswerEntry = session.answers[currentQ?.id] || {
    questionId: currentQ?.id,
  };

  const updateAnswer = (qId: string, patch: Partial<StudentAnswerEntry>) => {
    const prev = session.answers[qId] || { questionId: qId };
    onUpdateSession({
      ...session,
      answers: {
        ...session.answers,
        [qId]: { ...prev, ...patch },
      },
    });
  };

  const isQuestionAnswered = (qId: string): boolean => {
    const q = QUESTION_MAP[qId];
    const e = session.answers[qId];
    if (!q || !e) return false;
    if (q.type === 'mcq') return e.mcqSelected !== undefined && e.mcqSelected !== null;
    if (q.type === 'fill' || q.type === 'short') return Boolean(e.textAnswer?.trim());
    if (q.type === 'creative') {
      return Boolean(
        e.creativeAnswers?.['ক']?.trim() ||
          e.creativeAnswers?.['খ']?.trim() ||
          e.creativeAnswers?.['গ']?.trim()
      );
    }
    return false;
  };

  const stats = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      if (isQuestionAnswered(q.id)) answered++;
      if (session.answers[q.id]?.flaggedForReview) flagged++;
    }
    return {
      total: questions.length,
      answered,
      flagged,
      unanswered: questions.length - answered,
    };
  }, [questions, session.answers]);

  // Keyboard navigation
  useEffect(() => {
    if (selfEvalStep || confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'ArrowRight' && !isInput) {
        onUpdateSession({
          ...session,
          currentIndex: Math.min(questions.length - 1, session.currentIndex + 1),
        });
      } else if (e.key === 'ArrowLeft' && !isInput) {
        onUpdateSession({
          ...session,
          currentIndex: Math.max(0, session.currentIndex - 1),
        });
      } else if (!isInput && currentQ?.type === 'mcq') {
        if (['1', '2', '3', '4'].includes(e.key)) {
          updateAnswer(currentQ.id, { mcqSelected: Number(e.key) - 1 });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selfEvalStep, confirmOpen, session, questions.length, currentQ]);

  const handleSubmitRequest = () => {
    setConfirmOpen(false);
    if (subjectiveQuestions.length > 0) {
      // Pre-fill auto-checked numeric creative sub-questions
      const updatedAnswers = { ...session.answers };
      for (const sq of subjectiveQuestions) {
        if (sq.type === 'creative') {
          const entry = updatedAnswers[sq.id] || { questionId: sq.id };
          const nextMarks = { ...(entry.creativeSelfMarks || {}) };
          sq.subQuestions.forEach((sub) => {
            if (!nextMarks[sub.label]) {
              const auto = autoSuggestCreativeSubMark(
                entry.creativeAnswers?.[sub.label],
                sub.acceptedNumericAnswers
              );
              if (auto) nextMarks[sub.label] = auto;
            }
          });
          updatedAnswers[sq.id] = { ...entry, creativeSelfMarks: nextMarks };
        }
      }
      onUpdateSession({ ...session, answers: updatedAnswers });
      setSelfEvalStep(true);
    } else {
      const result = evaluateExamSession(session, profile, examPattern);
      onCompleteExam(result);
    }
  };

  const handleFinalizeSelfEval = () => {
    const result = evaluateExamSession(session, profile, examPattern);
    onCompleteExam(result);
  };

  if (!currentQ) {
    return (
      <div className="max-w-3xl mx-auto p-6 text-center space-y-4">
        <p className="text-lg font-bold">এই পরীক্ষায় কোনো প্রশ্ন পাওয়া যায়নি।</p>
        <button
          type="button"
          onClick={onExitExam}
          className="tap-target px-6 py-3 rounded-xl bg-slate-800 text-white font-bold"
        >
          হোম স্ক্রিনে ফিরে যান
        </button>
      </div>
    );
  }

  // Self-evaluation step for Short & Creative questions
  if (selfEvalStep) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-2">
          {timeExpiredNotice && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3 text-sm font-semibold text-amber-800 dark:text-amber-200 mb-3">
              নির্ধারিত সময় শেষ হয়েছে! আপনার উত্তর স্বয়ংক্রিয়ভাবে জমা হয়েছে। এখন নিচের মডেল উত্তর মিলিয়ে স্ব-মূল্যায়ন সম্পন্ন করুন।
            </div>
          )}
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            সংক্ষিপ্ত ও সৃজনশীল প্রশ্নের স্ব-মূল্যায়ন
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            তোমার লেখা উত্তরের সাথে মডেল উত্তর ও ধাপে ধাপে সমাধান মিলিয়ে প্রতিটি প্রশ্নে &quot;সঠিক / আংশিক / ভুল&quot; নির্বাচন করো। সংখ্যাগত চূড়ান্ত উত্তরগুলো স্বয়ংক্রিয়ভাবে যাচাই করা হয়েছে।
          </p>
        </div>

        <div className="space-y-5">
          {subjectiveQuestions.map((sq, idx) => {
            const entry = session.answers[sq.id] || { questionId: sq.id };
            const chapter = CHAPTER_MAP[sq.chapterId];

            if (sq.type === 'short') {
              const mark = entry.shortSelfMark;
              return (
                <div
                  key={sq.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      সংক্ষিপ্ত #{toBengaliDigits(sq.serial)} · {chapter?.shortName} · ১ নম্বর
                    </span>
                    <span>প্রশ্ন {toBengaliDigits(idx + 1)}</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    <MathText text={sq.question} />
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200 dark:border-slate-700">
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                        তোমার লেখা উত্তর:
                      </p>
                      <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                        {entry.textAnswer?.trim() || 'কোনো উত্তর লেখা হয়নি'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-4 border border-emerald-200 dark:border-emerald-800">
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                        মডেল উত্তর:
                      </p>
                      <p className="text-sm text-slate-900 dark:text-slate-100 font-medium">
                        <MathText text={sq.modelAnswer} />
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-2">
                      তোমার মূল্যায়ন:
                    </span>
                    {(
                      [
                        { id: 'correct', label: 'সঠিক (১)', cls: 'bg-emerald-600 text-white' },
                        { id: 'partial', label: 'আংশিক (০.৫)', cls: 'bg-amber-500 text-white' },
                        { id: 'wrong', label: 'ভুল (০)', cls: 'bg-rose-600 text-white' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateAnswer(sq.id, { shortSelfMark: opt.id })}
                        className={`tap-target px-4 py-2 rounded-xl text-sm font-bold border transition-all ${
                          mark === opt.id
                            ? `${opt.cls} border-transparent shadow-sm`
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }

            // Creative Question Self-Eval
            const subMarks = [creativeMarks.ka, creativeMarks.kha, creativeMarks.ga];
            return (
              <div
                key={sq.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    সৃজনশীল #{toBengaliDigits(sq.serial)} · {chapter?.shortName} · মোট{' '}
                    {toBengaliDigits(subMarks[0] + subMarks[1] + subMarks[2])} নম্বর
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">উদ্দীপক:</p>
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    <MathText text={sq.stimulus} />
                  </p>
                </div>

                <div className="space-y-4">
                  {sq.subQuestions.map((sub, sIdx) => {
                    const maxSub = subMarks[sIdx];
                    const userVal = entry.creativeAnswers?.[sub.label] || '';
                    const autoStatus = autoSuggestCreativeSubMark(
                      userVal,
                      sub.acceptedNumericAnswers
                    );
                    const selectedMark = entry.creativeSelfMarks?.[sub.label] || autoStatus;

                    return (
                      <div
                        key={sub.label}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {sub.label}. <MathText text={sub.prompt} />
                          </p>
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            নম্বর: {toBengaliDigits(maxSub)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 text-sm">
                            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                              তোমার উত্তর:
                            </p>
                            <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                              {userVal.trim() || 'উত্তর দেওয়া হয়নি'}
                            </p>
                            {autoStatus && (
                              <p
                                className={`mt-2 text-xs font-bold ${
                                  autoStatus === 'correct'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {autoStatus === 'correct'
                                  ? 'অটো-যাচাই: চূড়ান্ত সংখ্যাগত উত্তর সঠিক হয়েছে'
                                  : 'অটো-যাচাই: চূড়ান্ত মান মেলেনি (ধাপ অনুযায়ী আংশিক নম্বর দিতে পারো)'}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 text-sm space-y-1">
                            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              ধাপে ধাপে সমাধান:
                            </p>
                            {sub.solutionSteps.map((st, i) => (
                              <p key={i} className="text-slate-800 dark:text-slate-200">
                                • <MathText text={st} />
                              </p>
                            ))}
                            <p className="font-bold text-emerald-800 dark:text-emerald-300 pt-1">
                              চূড়ান্ত উত্তর: <MathText text={sub.finalAnswer} />
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(
                            [
                              {
                                id: 'correct',
                                label: `পূর্ণ (${toBengaliDigits(maxSub)})`,
                                cls: 'bg-emerald-600 text-white',
                              },
                              {
                                id: 'partial',
                                label: `আংশিক (${toBengaliDigits(maxSub / 2)})`,
                                cls: 'bg-amber-500 text-white',
                              },
                              {
                                id: 'wrong',
                                label: 'শূন্য (০)',
                                cls: 'bg-rose-600 text-white',
                              },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateAnswer(sq.id, {
                                  creativeSelfMarks: {
                                    ...(entry.creativeSelfMarks || {}),
                                    [sub.label]: opt.id,
                                  },
                                })
                              }
                              className={`tap-target px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                                selectedMark === opt.id
                                  ? `${opt.cls} border-transparent`
                                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="sticky bottom-4 z-20 flex justify-end">
          <button
            type="button"
            onClick={handleFinalizeSelfEval}
            className="tap-target inline-flex items-center gap-2 rounded-2xl px-8 py-4 font-bold text-base shadow-lg"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <CheckCircle2 className="w-5 h-5" />
            চূড়ান্ত ফলাফল ও বিশ্লেষণ দেখুন
          </button>
        </div>
      </div>
    );
  }

  const chapter = CHAPTER_MAP[currentQ.chapterId];
  const progressPercent = Math.round(((session.currentIndex + 1) / questions.length) * 100);
  const lowTime = session.remainingSeconds <= 120;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Status Strip */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {session.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            প্রশ্ন {toBengaliDigits(session.currentIndex + 1)} / {toBengaliDigits(questions.length)} · উত্তর দেওয়া হয়েছে {toBengaliDigits(stats.answered)}টি
            {session.negativeMarking ? ' · নেগেটিভ মার্কিং চালু (-০.২৫)' : ''}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 font-bold text-base tabular-nums border ${
              lowTime
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatTimerBengali(session.remainingSeconds)}</span>
          </div>

          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="tap-target inline-flex items-center gap-2 rounded-xl px-5 py-2.5 font-bold text-sm shadow-sm whitespace-nowrap"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Send className="w-4 h-4" />
            জমা দিন
          </button>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full transition-all duration-200"
            style={{
              width: `${progressPercent}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </div>

      {/* Main Split: Question Area + Navigator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Card */}
        <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300 font-medium">
              <span>প্রশ্ন {toBengaliDigits(session.currentIndex + 1)}</span>
              <span aria-hidden="true">·</span>
              <span>{chapter?.name}</span>
              <span aria-hidden="true">·</span>
              <span>কাঠিন্য: {currentQ.difficulty}</span>
            </div>

            <button
              type="button"
              onClick={() =>
                updateAnswer(currentQ.id, {
                  flaggedForReview: !currentEntry.flaggedForReview,
                })
              }
              className={`tap-target inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold border transition-colors ${
                currentEntry.flaggedForReview
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              {currentEntry.flaggedForReview ? 'পরে দেখার জন্য চিহ্নিত' : 'পরে দেখব'}
            </button>
          </div>

          {/* Question Body */}
          {currentQ.type === 'mcq' && (
            <div className="space-y-5">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                <MathText text={currentQ.question} />
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {currentQ.options.map((opt, idx) => {
                  const selected = currentEntry.mcqSelected === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => updateAnswer(currentQ.id, { mcqSelected: idx })}
                      className={`tap-target text-left rounded-2xl p-4 border-2 transition-all flex items-center gap-3 text-base sm:text-lg font-semibold ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-100 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${
                          selected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {MCQ_LABELS[idx]}
                      </span>
                      <MathText text={opt} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {currentQ.type === 'fill' && (
            <div className="space-y-5">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                <MathText text={currentQ.question} />
              </h2>
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                  শূন্যস্থানের সঠিক উত্তর লেখো (বাংলা বা ইংরেজি অঙ্কে):
                </label>
                <input
                  type="text"
                  value={currentEntry.textAnswer || ''}
                  onChange={(e) => updateAnswer(currentQ.id, { textAnswer: e.target.value })}
                  placeholder="এখানে উত্তর লিখুন (যেমন: ১২০০ অথবা 1/2)"
                  className="w-full min-h-[54px] rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-5 py-3 text-lg font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                />
                {currentQ.serial === 30 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    টিপস: দুটি শূন্যস্থানের উত্তর একসাথে &quot;দৈর্ঘ্য × প্রস্থ&quot; এভাবে লিখুন।
                  </p>
                )}
              </div>
            </div>
          )}

          {currentQ.type === 'short' && (
            <div className="space-y-5">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                <MathText text={currentQ.question} />
              </h2>
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                  সংক্ষিপ্ত উত্তর লেখো (জমা দেওয়ার পর মডেল উত্তরের সাথে মিলিয়ে নিতে পারবে):
                </label>
                <textarea
                  rows={4}
                  value={currentEntry.textAnswer || ''}
                  onChange={(e) => updateAnswer(currentQ.id, { textAnswer: e.target.value })}
                  placeholder="তোমার উত্তর বা সমাধান এখানে লেখো..."
                  className="w-full rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          )}

          {currentQ.type === 'creative' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-5">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                  উদ্দীপক:
                </p>
                <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                  <MathText text={currentQ.stimulus} />
                </p>
              </div>

              <div className="space-y-4">
                {currentQ.subQuestions.map((sub, sIdx) => {
                  const marksList = [creativeMarks.ka, creativeMarks.kha, creativeMarks.ga];
                  return (
                    <div
                      key={sub.label}
                      className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                          {sub.label}. <MathText text={sub.prompt} />
                        </p>
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          নম্বর: {toBengaliDigits(marksList[sIdx])}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={currentEntry.creativeAnswers?.[sub.label] || ''}
                        onChange={(e) =>
                          updateAnswer(currentQ.id, {
                            creativeAnswers: {
                              ...(currentEntry.creativeAnswers || {}),
                              [sub.label]: e.target.value,
                            },
                          })
                        }
                        placeholder={`${sub.label}-এর উত্তর বা চূড়ান্ত মান লেখো...`}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Previous / Next Controls */}
          <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={session.currentIndex === 0}
              onClick={() =>
                onUpdateSession({
                  ...session,
                  currentIndex: Math.max(0, session.currentIndex - 1),
                })
              }
              className="tap-target inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 font-bold text-sm text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              পূর্ববর্তী
            </button>

            {session.currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateSession({
                    ...session,
                    currentIndex: Math.min(questions.length - 1, session.currentIndex + 1),
                  })
                }
                className="tap-target inline-flex items-center gap-2 rounded-xl px-6 py-2.5 font-bold text-sm shadow-sm"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                পরবর্তী
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="tap-target inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-2.5 font-bold text-sm shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                পরীক্ষা শেষ করুন
              </button>
            )}
          </div>
        </div>

        {/* Navigation Grid Sidebar */}
        <aside className="lg:col-span-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              প্রশ্ন নেভিগেশন
            </h2>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {toBengaliDigits(stats.answered)}/{toBengaliDigits(stats.total)}
            </span>
          </div>

          {/* Legend (Icon/Text + Color, never hue-only) */}
          <div className="grid grid-cols-3 gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-emerald-600 shrink-0" />
              <span>উত্তর ({toBengaliDigits(stats.answered)})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-amber-500 shrink-0" />
              <span>পরে ({toBengaliDigits(stats.flagged)})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
              <span>বাকি ({toBengaliDigits(stats.unanswered)})</span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-2 max-h-[380px] overflow-y-auto p-1">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q.id);
              const flagged = session.answers[q.id]?.flaggedForReview;
              const isCurrent = idx === session.currentIndex;

              let btnClass =
                'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
              if (flagged) {
                btnClass = 'bg-amber-500 text-white';
              } else if (answered) {
                btnClass = 'bg-emerald-600 text-white';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onUpdateSession({ ...session, currentIndex: idx })}
                  className={`min-h-[44px] rounded-xl text-sm font-bold tabular-nums transition-transform ${btnClass} ${
                    isCurrent ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-105' : ''
                  }`}
                >
                  {toBengaliDigits(idx + 1)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onExitExam}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            পরে চালিয়ে যাওয়ার জন্য বিরতি নিন
          </button>
        </aside>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  পরীক্ষা জমা দিতে চাও?
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  মোট {toBengaliDigits(stats.total)}টি প্রশ্নের মধ্যে{' '}
                  <strong>{toBengaliDigits(stats.answered)}টি</strong> উত্তর দিয়েছ এবং{' '}
                  <strong>{toBengaliDigits(stats.unanswered)}টি</strong> বাকি আছে।
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-3 font-bold text-sm text-slate-700 dark:text-slate-200"
              >
                ফিরে গিয়ে দেখি
              </button>
              <button
                type="button"
                onClick={handleSubmitRequest}
                className="tap-target rounded-xl px-4 py-3 font-bold text-sm shadow-sm"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                হ্যাঁ, জমা দিন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
