import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Inbox,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { runAiEvaluateNotebook } from '../services/aiClient';
import {
  loadAllNotebooksForTeacher,
  loadGradingConfigFromFirestore,
  loadNotebookPagesFromFirestore,
  loadTeacherNotebookReview,
  loadTeacherRulesFromFirestore,
  markNotebookAiEvaluated,
} from '../services/firebase';
import {
  ExamPatternConfig,
  GradingConfig,
  NotebookSubmission,
  QuestionTypeCategory,
  TeacherNotebookReview,
  TeacherRule,
} from '../types';
import { formatDateBengali, toBengaliDigits } from '../utils/bengali';
import { TeacherNotebookReviewModal } from './TeacherNotebookReviewModal';

interface TeacherNotebookInboxProps {
  teacherEmail: string;
  examPattern: ExamPatternConfig;
  onBackHome: () => void;
  onOpenSettings: () => void;
}

export const TeacherNotebookInbox: React.FC<TeacherNotebookInboxProps> = ({
  teacherEmail,
  examPattern,
  onBackHome,
  onOpenSettings,
}) => {
  const [sectionTab, setSectionTab] = useState<'inbox' | 'calibration'>('inbox');
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'ai_evaluated' | 'teacher_approved'>('all');

  const [notebooks, setNotebooks] = useState<NotebookSubmission[]>([]);
  const [reviewsMap, setReviewsMap] = useState<Record<string, TeacherNotebookReview>>({});
  const [gradingConfig, setGradingConfig] = useState<GradingConfig>({
    answerOnlyRule: 'partial',
    unitDeduction: 'none',
    carryForwardCredit: true,
    allowUnapprovedReturn: false,
  });
  const [teacherRules, setTeacherRules] = useState<TeacherRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Batch evaluation state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchProgress, setBatchProgress] = useState<{
    running: boolean;
    done: number;
    total: number;
    currentTitle: string;
    errors: string[];
  }>({ running: false, done: 0, total: 0, currentTitle: '', errors: [] });

  const [singleRunningId, setSingleRunningId] = useState<string | null>(null);
  const [activeModalNotebook, setActiveModalNotebook] = useState<NotebookSubmission | null>(null);

  const loadInboxData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [nbs, gCfg, rules] = await Promise.all([
        loadAllNotebooksForTeacher(),
        loadGradingConfigFromFirestore(),
        loadTeacherRulesFromFirestore(),
      ]);
      setNotebooks(nbs);
      setGradingConfig(gCfg);
      setTeacherRules(rules);

      // Load reviews in parallel for AI-evaluated & approved notebooks to power status & calibration report
      const evaluated = nbs.filter((n) => n.status !== 'new').slice(0, 60);
      const revEntries = await Promise.all(
        evaluated.map(async (nb) => {
          try {
            const rev = await loadTeacherNotebookReview(nb.id);
            return [nb.id, rev] as const;
          } catch {
            return [nb.id, null] as const;
          }
        })
      );
      const map: Record<string, TeacherNotebookReview> = {};
      revEntries.forEach(([id, rev]) => {
        if (rev) map[id] = rev;
      });
      setReviewsMap(map);
    } catch {
      setErrorMsg('খাতার ইনবক্স লোড করা যায়নি। ইন্টারনেট সংযোগ ও শিক্ষক লগইন যাচাই করুন।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInboxData();
  }, [loadInboxData]);

  const filteredNotebooks = useMemo(() => {
    if (statusFilter === 'all') return notebooks;
    return notebooks.filter((n) => n.status === statusFilter);
  }, [notebooks, statusFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const evaluateSingleNotebook = async (nb: NotebookSubmission) => {
    const pages = await loadNotebookPagesFromFirestore(nb.id);
    if (pages.length === 0) {
      throw new Error(`"${nb.examTitle}" খাতার কোনো ছবি পাওয়া যায়নি।`);
    }
    const res = await runAiEvaluateNotebook({
      pages,
      examPattern,
      gradingConfig,
      teacherRules,
    });
    const existingRev = reviewsMap[nb.id];
    const nextReview: TeacherNotebookReview = {
      notebookId: nb.id,
      items: res.items,
      aiTotalMarks: res.totalProposedMarks,
      finalTotalMarks: res.totalProposedMarks,
      totalMaxMarks: res.totalMaxMarks || nb.totalMaxMarks,
      strengths: res.strengths,
      improvements: res.improvements,
      outOfBoundsWarnings: res.outOfBoundsWarnings,
      detectedPageMappings: res.detectedPageMappings,
      decisionLog: existingRev?.decisionLog || [],
      teacherSummaryMsg: existingRev?.teacherSummaryMsg || '',
      studentFeedbackMsg: existingRev?.studentFeedbackMsg || '',
      guardianMessageMsg: existingRev?.guardianMessageMsg || '',
      whatsappSent: existingRev?.whatsappSent || false,
      whatsappSentAtIso: existingRev?.whatsappSentAtIso,
      teacherPreMarks: existingRev?.teacherPreMarks,
      approvedBy: teacherEmail,
    };

    const updatedNb = await markNotebookAiEvaluated(
      nb,
      nextReview,
      gradingConfig.allowUnapprovedReturn
    );
    setNotebooks((prev) => prev.map((x) => (x.id === nb.id ? updatedNb : x)));
    setReviewsMap((prev) => ({ ...prev, [nb.id]: nextReview }));
  };

  const handleRunSingleAi = async (nb: NotebookSubmission) => {
    setSingleRunningId(nb.id);
    setErrorMsg('');
    try {
      await evaluateSingleNotebook(nb);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI মূল্যায়ন ব্যর্থ হয়েছে।');
    } finally {
      setSingleRunningId(null);
    }
  };

  const handleRunBatchAi = async () => {
    const queue = notebooks.filter((n) => selectedIds.includes(n.id));
    if (queue.length === 0) return;

    setBatchProgress({
      running: true,
      done: 0,
      total: queue.length,
      currentTitle: queue[0].examTitle,
      errors: [],
    });

    const batchErrors: string[] = [];
    for (let i = 0; i < queue.length; i++) {
      const nb = queue[i];
      setBatchProgress({
        running: true,
        done: i,
        total: queue.length,
        currentTitle: `${nb.studentName} — ${nb.examTitle}`,
        errors: [...batchErrors],
      });
      try {
        await evaluateSingleNotebook(nb);
      } catch (err) {
        batchErrors.push(
          `${nb.studentName}: ${err instanceof Error ? err.message : 'ব্যর্থ হয়েছে'}`
        );
      }
    }

    setBatchProgress({
      running: false,
      done: queue.length,
      total: queue.length,
      currentTitle: '',
      errors: batchErrors,
    });
    setSelectedIds([]);
  };

  // Calibration Report Metrics across all reviewed notebooks
  const calibrationStats = useMemo(() => {
    const allReviews = Object.values(reviewsMap);
    let calibratedNotebooksCount = 0;
    let over20PctGapNotebooks = 0;
    let totalAbsGapPct = 0;
    let unreadableCount = 0;
    let totalOverrides = 0;
    let totalItemsReviewed = 0;

    const byCategory: Record<
      QuestionTypeCategory,
      { total: number; overridden: number; gapSum: number; gapCount: number }
    > = {
      numeric: { total: 0, overridden: 0, gapSum: 0, gapCount: 0 },
      verbal: { total: 0, overridden: 0, gapSum: 0, gapCount: 0 },
      geometry: { total: 0, overridden: 0, gapSum: 0, gapCount: 0 },
    };

    for (const rev of allReviews) {
      let nbTeacherSum = 0;
      let nbAiSum = 0;
      let nbMaxSum = 0;
      let hasPreOrVerified = false;

      for (const it of rev.items) {
        totalItemsReviewed++;
        if (it.aiVerdict === 'unreadable') unreadableCount++;

        const cat = byCategory[it.questionTypeCategory || 'numeric'];
        cat.total++;

        const wasOverridden =
          it.teacherStatus === 'teacher_overridden' ||
          it.teacherStatus === 'reevaluated_changed';
        if (wasOverridden) {
          totalOverrides++;
          cat.overridden++;
        }

        const preMark = rev.teacherPreMarks?.[it.questionRef];
        const finalTeacherMark =
          typeof preMark === 'number'
            ? preMark
            : it.teacherStatus !== 'ai_proposed' && typeof it.teacherMarks === 'number'
            ? it.teacherMarks
            : null;

        const aiMark = typeof it.aiProposedMarks === 'number' ? it.aiProposedMarks : 0;
        if (finalTeacherMark !== null && it.maxMarks > 0) {
          hasPreOrVerified = true;
          nbTeacherSum += finalTeacherMark;
          nbAiSum += aiMark;
          nbMaxSum += it.maxMarks;

          const itemGap = (Math.abs(finalTeacherMark - aiMark) / it.maxMarks) * 100;
          cat.gapSum += itemGap;
          cat.gapCount++;
        }
      }

      if (hasPreOrVerified && nbMaxSum > 0) {
        calibratedNotebooksCount++;
        const gapPct = (Math.abs(nbTeacherSum - nbAiSum) / nbMaxSum) * 100;
        totalAbsGapPct += gapPct;
        if (gapPct > 20) over20PctGapNotebooks++;
      }
    }

    const categoryRows = (
      [
        { key: 'numeric' as const, label: 'সংখ্যাগত অঙ্ক' },
        { key: 'verbal' as const, label: 'কথার / সংজ্ঞা প্রশ্ন' },
        { key: 'geometry' as const, label: 'জ্যামিতি ও পরিমাপ' },
      ] as const
    ).map((c) => {
      const stat = byCategory[c.key];
      const overrideRate =
        stat.total > 0 ? Math.round((stat.overridden / stat.total) * 100) : 0;
      const avgGap =
        stat.gapCount > 0 ? Math.round(stat.gapSum / stat.gapCount) : 0;
      return {
        ...c,
        total: stat.total,
        overridden: stat.overridden,
        overrideRate,
        avgGap,
      };
    });

    const hardestCategory = [...categoryRows].sort(
      (a, b) => b.overrideRate + b.avgGap - (a.overrideRate + a.avgGap)
    )[0];

    return {
      reviewedCount: allReviews.length,
      calibratedNotebooksCount,
      avgGapPercent:
        calibratedNotebooksCount > 0
          ? Math.round(totalAbsGapPct / calibratedNotebooksCount)
          : 0,
      over20PctGapNotebooks,
      unreadableCount,
      totalOverrides,
      totalItemsReviewed,
      categoryRows,
      hardestCategory,
    };
  }, [reviewsMap]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
            শিক্ষক AI পরীক্ষক · {teacherEmail}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            হাতে লেখা খাতার ইনবক্স ও AI যাচাই
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSectionTab('inbox')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold flex items-center gap-1.5 ${
                sectionTab === 'inbox'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Inbox className="w-4 h-4" />
              খাতার ইনবক্স ({toBengaliDigits(notebooks.length)})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('calibration')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold flex items-center gap-1.5 ${
                sectionTab === 'calibration'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              AI কতটা নির্ভরযোগ্য
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs sm:text-sm font-bold"
          >
            নীতি ও নির্দেশনা ({toBengaliDigits(teacherRules.length)})
          </button>

          <button
            type="button"
            onClick={onBackHome}
            className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs sm:text-sm font-bold"
          >
            হোম
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm font-bold text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {sectionTab === 'inbox' ? (
        <div className="space-y-4">
          {/* Batch Runner & Filter Toolbar */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'সব খাতা' },
                  { id: 'new', label: 'নতুন' },
                  { id: 'ai_evaluated', label: 'AI দেখেছে' },
                  { id: 'teacher_approved', label: 'অনুমোদিত' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    statusFilter === f.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  disabled={batchProgress.running}
                  onClick={handleRunBatchAi}
                  className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2 text-xs sm:text-sm font-bold disabled:opacity-50"
                >
                  <Play className="w-4 h-4" />
                  নির্বাচিত খাতাগুলো একসঙ্গে দেখো ({toBengaliDigits(selectedIds.length)})
                </button>
              )}

              <button
                type="button"
                onClick={loadInboxData}
                disabled={loading}
                className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs sm:text-sm font-bold"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                রিফ্রেশ
              </button>
            </div>
          </div>

          {/* Batch Progress Bar */}
          {(batchProgress.running || batchProgress.total > 0) && (
            <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-4 space-y-2">
              <div className="flex items-center justify-between text-sm font-bold text-indigo-950 dark:text-indigo-100">
                <span>
                  {batchProgress.running
                    ? `একের পর এক AI মূল্যায়ন চলছে: ${batchProgress.currentTitle}`
                    : 'ব্যাচ AI মূল্যায়ন সম্পন্ন হয়েছে'}
                </span>
                <span className="tabular-nums">
                  {toBengaliDigits(batchProgress.done)} / {toBengaliDigits(batchProgress.total)}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-indigo-200 dark:bg-indigo-900 overflow-hidden">
                <div
                  className="h-full bg-indigo-700 transition-all duration-300"
                  style={{
                    width: `${
                      batchProgress.total > 0
                        ? Math.round((batchProgress.done / batchProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              {batchProgress.errors.length > 0 && (
                <div className="text-xs font-bold text-rose-700 dark:text-rose-300 space-y-0.5 pt-1">
                  {batchProgress.errors.map((e, i) => (
                    <p key={i}>• {e}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Notebook Table / Cards */}
          {loading ? (
            <p className="py-12 text-center text-sm text-slate-500">খাতার তালিকা লোড হচ্ছে...</p>
          ) : filteredNotebooks.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <ClipboardList className="w-10 h-10 mx-auto text-slate-400" />
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                এই তালিকায় কোনো হাতে লেখা খাতা পাওয়া যায়নি।
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredNotebooks.map((nb) => {
                const rev = reviewsMap[nb.id];
                const isSelected = selectedIds.includes(nb.id);
                const unverified = rev
                  ? rev.items.filter((it) => it.teacherStatus === 'ai_proposed').length
                  : 0;
                return (
                  <div
                    key={nb.id}
                    className={`rounded-2xl bg-white dark:bg-slate-900 border p-5 shadow-sm space-y-3 ${
                      isSelected
                        ? 'border-indigo-600 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(nb.id)}
                          className="w-4 h-4 mt-1 rounded accent-indigo-700"
                        />
                        <div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {nb.studentName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {nb.examTitle} · {toBengaliDigits(nb.studentMobile)}
                          </p>
                        </div>
                      </label>

                      {nb.status === 'teacher_approved' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold shrink-0">
                          অনুমোদিত ✓
                        </span>
                      ) : nb.status === 'ai_evaluated' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold shrink-0">
                          AI দেখেছে {unverified > 0 ? `(${toBengaliDigits(unverified)} বাকি)` : '✓'}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-xs font-bold shrink-0">
                          নতুন খাতা
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>
                        পৃষ্ঠা: {toBengaliDigits(nb.pageCount)}টি · {formatDateBengali(nb.createdAtIso)}
                      </span>
                      {rev && (
                        <span className="font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                          নম্বর: {toBengaliDigits(rev.finalTotalMarks)}/{toBengaliDigits(rev.totalMaxMarks)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={singleRunningId === nb.id || batchProgress.running}
                        onClick={() => handleRunSingleAi(nb)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-3.5 py-1.5 text-xs font-bold disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {singleRunningId === nb.id
                          ? 'AI দেখছে...'
                          : rev
                          ? 'আবার AI দেখো'
                          : 'AI দিয়ে দেখো'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveModalNotebook(nb)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        যাচাই, লাল দাগ ও ফেরত →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* CALIBRATION REPORT SECTION */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">গড় নম্বর-তফাত (শিক্ষক বনাম AI)</p>
              <p className="text-3xl font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-1">
                {toBengaliDigits(calibrationStats.avgGapPercent)}%
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {toBengaliDigits(calibrationStats.calibratedNotebooksCount)}টি খাতার ভিত্তিতে
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">২০%-এর বেশি তফাত হওয়া খাতা</p>
              <p className="text-3xl font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
                {toBengaliDigits(calibrationStats.over20PctGapNotebooks)}টি
              </p>
              <p className="text-xs text-slate-500 mt-1">সতর্ক নজরদারির জন্য চিহ্নিত</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">শিক্ষকের &quot;AI ভুল&quot; সংশোধন</p>
              <p className="text-3xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
                {toBengaliDigits(calibrationStats.totalOverrides)} বার
              </p>
              <p className="text-xs text-slate-500 mt-1">
                মোট {toBengaliDigits(calibrationStats.totalItemsReviewed)}টি আইটেমের মধ্যে
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500">&quot;পড়া যায়নি&quot; চিহ্নিত অংশ</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {toBengaliDigits(calibrationStats.unreadableCount)}টি
              </p>
              <p className="text-xs text-slate-500 mt-1">অনুমান না করে শিক্ষককে পাঠানো হয়েছে</p>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              প্রশ্নের ধরন অনুযায়ী AI-এর নির্ভুলতা ও ভুলের হার
            </h2>

            {calibrationStats.hardestCategory && calibrationStats.totalItemsReviewed > 0 && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 flex items-center gap-2.5 text-sm font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>
                  AI সবচেয়ে বেশি ভুল/সংশোধন প্রয়োজন হয়: <u>{calibrationStats.hardestCategory.label}</u> ধরনে।
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-4 font-bold">প্রশ্নের ধরন</th>
                    <th className="py-3 px-3 font-bold tabular-nums">মোট অংশ</th>
                    <th className="py-3 px-3 font-bold tabular-nums">শিক্ষক বদলেছেন</th>
                    <th className="py-3 px-3 font-bold tabular-nums">ভুলের/সংশোধনের হার</th>
                    <th className="py-3 pl-3 font-bold tabular-nums text-right">গড় নম্বর-তফাত</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {calibrationStats.categoryRows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3 pr-4 font-bold">{row.label}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.total)}</td>
                      <td className="py-3 px-3 tabular-nums font-bold text-rose-700 dark:text-rose-400">
                        {toBengaliDigits(row.overridden)} বার
                      </td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.overrideRate)}%</td>
                      <td className="py-3 pl-3 tabular-nums text-right">
                        {toBengaliDigits(row.avgGap)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                ক্যালিব্রেশন পদ্ধতি: যেকোনো নতুন খাতা খুলে &quot;AI দিয়ে দেখো&quot; চাপার আগে শিক্ষকের অগ্রিম নম্বর বসিয়ে নিন, অথবা যাচাই-সারিতে শিক্ষক ঠিক/ভুল দিলে এই রিপোর্ট স্বয়ংক্রিয়ভাবে হালনাগাদ হয়।
              </span>
            </div>
          </div>
        </div>
      )}

      {activeModalNotebook && (
        <TeacherNotebookReviewModal
          notebook={activeModalNotebook}
          teacherEmail={teacherEmail}
          examPattern={examPattern}
          gradingConfig={gradingConfig}
          teacherRules={teacherRules}
          onRuleCreated={(newRule) => setTeacherRules((prev) => [newRule, ...prev])}
          onNotebookUpdated={(updated) => {
            setNotebooks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            setActiveModalNotebook(updated);
            loadTeacherNotebookReview(updated.id)
              .then((rev) => {
                if (rev) setReviewsMap((prev) => ({ ...prev, [updated.id]: rev }));
              })
              .catch(() => {});
          }}
          onClose={() => setActiveModalNotebook(null)}
        />
      )}
    </div>
  );
};
