import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  NotebookPen,
  RefreshCw,
  Save,
} from 'lucide-react';
import { CHAPTER_MAP } from '../data/chapters';
import { ALL_QUESTIONS, QUESTION_MAP } from '../data/questions';
import { ExamResultRecord } from '../types';
import { toBengaliDigits } from '../utils/bengali';
import { MathText } from './MathText';

interface RevisionAndNotebookProps {
  initialTab: 'revision' | 'notebook';
  latestResult: ExamResultRecord | null;
  wrongPoolIds: string[];
  masteredIds: string[];
  bookmarkedIds: string[];
  notesMap: Record<string, string>;
  onToggleMastered: (qId: string) => void;
  onToggleBookmark: (qId: string) => void;
  onSaveNote: (qId: string, note: string) => void;
  onStartWrongDrill: (ids: string[]) => void;
}

type FilterMode = 'all' | 'wrong' | 'unanswered' | 'bookmarked' | 'mastered';

const MCQ_LABELS = ['ক', 'খ', 'গ', 'ঘ'];

export const RevisionAndNotebook: React.FC<RevisionAndNotebookProps> = ({
  initialTab,
  latestResult,
  wrongPoolIds,
  masteredIds,
  bookmarkedIds,
  notesMap,
  onToggleMastered,
  onToggleBookmark,
  onSaveNote,
  onStartWrongDrill,
}) => {
  const [filter, setFilter] = useState<FilterMode>(
    initialTab === 'notebook' ? 'all' : wrongPoolIds.length > 0 ? 'wrong' : 'all'
  );
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>(notesMap);
  const [savedToastId, setSavedToastId] = useState<string | null>(null);

  const totalTracked = wrongPoolIds.length + masteredIds.length;

  const filteredQuestions = useMemo(() => {
    if (initialTab === 'notebook') {
      // Show questions that have notes or are in wrong/bookmark pool
      return ALL_QUESTIONS.filter(
        (q) =>
          Boolean(notesMap[q.id]?.trim()) ||
          wrongPoolIds.includes(q.id) ||
          bookmarkedIds.includes(q.id)
      );
    }

    if (filter === 'wrong') {
      return ALL_QUESTIONS.filter((q) => wrongPoolIds.includes(q.id));
    }
    if (filter === 'unanswered') {
      if (!latestResult?.answersSnapshot) return [];
      return (latestResult.questionIds || [])
        .map((id) => QUESTION_MAP[id])
        .filter((q) => {
          if (!q) return false;
          const e = latestResult.answersSnapshot?.[q.id];
          if (!e) return true;
          if (q.type === 'mcq') return e.mcqSelected === undefined || e.mcqSelected === null;
          if (q.type === 'fill' || q.type === 'short') return !e.textAnswer?.trim();
          return (
            !e.creativeAnswers?.['ক']?.trim() &&
            !e.creativeAnswers?.['খ']?.trim() &&
            !e.creativeAnswers?.['গ']?.trim()
          );
        });
    }
    if (filter === 'bookmarked') {
      return ALL_QUESTIONS.filter((q) => bookmarkedIds.includes(q.id));
    }
    if (filter === 'mastered') {
      return ALL_QUESTIONS.filter((q) => masteredIds.includes(q.id));
    }
    // 'all': if latestResult exists, show questions from latestResult; else all 140
    if (latestResult?.questionIds?.length) {
      return latestResult.questionIds.map((id) => QUESTION_MAP[id]).filter(Boolean);
    }
    return ALL_QUESTIONS;
  }, [initialTab, filter, latestResult, wrongPoolIds, masteredIds, bookmarkedIds, notesMap]);

  const handleSave = (qId: string) => {
    onSaveNote(qId, draftNotes[qId] || '');
    setSavedToastId(qId);
    setTimeout(() => setSavedToastId(null), 1500);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Summary Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {initialTab === 'notebook' ? (
              <>
                <NotebookPen className="w-6 h-6" style={{ color: 'var(--accent)' }} />
                আমার নোটবুক (ভুল প্রশ্নের ব্যক্তিগত নোট)
              </>
            ) : (
              <>
                <RefreshCw className="w-6 h-6" style={{ color: 'var(--accent)' }} />
                ভুল রিভিশন ও ভুল-সংশোধন কেন্দ্র
              </>
            )}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            আয়ত্ত হয়েছে:{' '}
            <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {toBengaliDigits(masteredIds.length)} / {toBengaliDigits(totalTracked)}
            </strong>{' '}
            · বুকমার্ক: <strong className="tabular-nums">{toBengaliDigits(bookmarkedIds.length)}</strong>
          </p>
        </div>

        {wrongPoolIds.length > 0 && (
          <button
            type="button"
            onClick={() => onStartWrongDrill(wrongPoolIds)}
            className="tap-target inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-sm shadow-sm"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <RefreshCw className="w-4 h-4" />
            ভুল-সংশোধন অনুশীলন শুরু ({toBengaliDigits(wrongPoolIds.length)}টি)
          </button>
        )}
      </div>

      {/* Filter Segmented Controls (Only in Revision tab) */}
      {initialTab === 'revision' && (
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 w-fit">
          {(
            [
              { id: 'all', label: 'সব প্রশ্ন' },
              { id: 'wrong', label: `ভুল (${toBengaliDigits(wrongPoolIds.length)})` },
              { id: 'unanswered', label: 'উত্তরহীন' },
              { id: 'bookmarked', label: `বুকমার্ক (${toBengaliDigits(bookmarkedIds.length)})` },
              { id: 'mastered', label: `আয়ত্ত (${toBengaliDigits(masteredIds.length)})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Question Cards */}
      {filteredQuestions.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2 text-slate-600 dark:text-slate-300">
          <p className="text-lg font-bold">এই ফিল্টারে কোনো প্রশ্ন পাওয়া যায়নি।</p>
          <p className="text-sm">
            পরীক্ষা দেওয়ার পর ভুল বা উত্তরহীন প্রশ্নগুলো এখানে স্বয়ংক্রিয়ভাবে যুক্ত হবে।
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuestions.map((q) => {
            const chapter = CHAPTER_MAP[q.chapterId];
            const isMastered = masteredIds.includes(q.id);
            const isBookmarked = bookmarkedIds.includes(q.id);
            const userEntry = latestResult?.answersSnapshot?.[q.id];

            return (
              <article
                key={q.id}
                className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>{chapter?.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {q.type === 'mcq'
                        ? `MCQ #${toBengaliDigits(q.serial)}`
                        : q.type === 'fill'
                        ? `শূন্যস্থান #${toBengaliDigits(q.serial)}`
                        : q.type === 'short'
                        ? `সংক্ষিপ্ত #${toBengaliDigits(q.serial)}`
                        : `সৃজনশীল #${toBengaliDigits(q.serial)}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.difficulty}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleBookmark(q.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1 ${
                        isBookmarked
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {isBookmarked ? 'বুকমার্ক করা' : 'বুকমার্ক'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleMastered(q.id)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1 ${
                        isMastered
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isMastered ? 'আয়ত্ত হয়েছে' : 'আয়ত্ত হিসেবে চিহ্নিত'}
                    </button>
                  </div>
                </div>

                {/* Question Text */}
                {q.type === 'creative' ? (
                  <div className="space-y-3">
                    <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      উদ্দীপক: <MathText text={q.stimulus} />
                    </p>
                    <div className="space-y-3">
                      {q.subQuestions.map((sub) => (
                        <div
                          key={sub.label}
                          className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200 dark:border-slate-700 space-y-1.5"
                        >
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {sub.label}. <MathText text={sub.prompt} />
                          </p>
                          <div className="text-sm text-slate-700 dark:text-slate-300 space-y-1">
                            {sub.solutionSteps.map((st, idx) => (
                              <p key={idx}>
                                • <MathText text={st} />
                              </p>
                            ))}
                            <p className="font-bold text-emerald-700 dark:text-emerald-400">
                              সঠিক উত্তর: <MathText text={sub.finalAnswer} />
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      <MathText text={q.question} />
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                      {userEntry && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 border border-slate-200 dark:border-slate-700">
                          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                            তোমার সর্বশেষ উত্তর:
                          </p>
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {q.type === 'mcq'
                              ? userEntry.mcqSelected !== undefined && userEntry.mcqSelected !== null
                                ? `${MCQ_LABELS[userEntry.mcqSelected]}. ${q.options[userEntry.mcqSelected]}`
                                : 'উত্তর দেওয়া হয়নি'
                              : userEntry.textAnswer?.trim() || 'উত্তর দেওয়া হয়নি'}
                          </p>
                        </div>
                      )}

                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3.5 border border-emerald-200 dark:border-emerald-800">
                        <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                          সঠিক উত্তর:
                        </p>
                        <p className="font-bold text-emerald-900 dark:text-emerald-100">
                          {q.type === 'mcq' ? (
                            <MathText text={`${MCQ_LABELS[q.correctIndex]}. ${q.options[q.correctIndex]}`} />
                          ) : q.type === 'fill' ? (
                            <MathText text={q.displayAnswer} />
                          ) : (
                            <MathText text={q.modelAnswer} />
                          )}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3.5">
                      <strong>ব্যাখ্যা:</strong> <MathText text={q.explanation} />
                    </p>
                  </div>
                )}

                {/* Personal Note Box ("আমার নোটবুক") */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400">
                    আমার নোট (এই অঙ্কের সূত্র বা মনে রাখার কৌশল লিখে রাখো):
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftNotes[q.id] ?? notesMap[q.id] ?? ''}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="যেমন: ২৫ দিয়ে গুণ মানে ১০০ দিয়ে গুণ করে ৪ দিয়ে ভাগ..."
                      className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleSave(q.id)}
                      className="tap-target inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shrink-0"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      <Save className="w-4 h-4" />
                      {savedToastId === q.id ? 'সংরক্ষিত!' : 'নোট সংরক্ষণ'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
