import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCheck,
  Clock,
  Eye,
  ExternalLink,
  MessageSquareText,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  runAiEvaluateNotebook,
  runAiGenerateMessages,
  runAiReevaluateNotebook,
} from '../services/aiClient';
import {
  loadNotebookPagesFromFirestore,
  loadTeacherNotebookReview,
  markNotebookAiEvaluated,
  publishNotebookToStudent,
  saveTeacherNotebookReview,
  saveTeacherRuleToFirestore,
} from '../services/firebase';
import {
  AiVerdict,
  EvaluationItem,
  ExamPatternConfig,
  GradingConfig,
  NotebookPageData,
  NotebookSubmission,
  RedInkAnnotation,
  TeacherDecisionLogEntry,
  TeacherNotebookReview,
  TeacherRule,
} from '../types';
import { toBengaliDigits } from '../utils/bengali';
import { getAllQuestionRefEntries } from '../utils/questionRefs';
import {
  AnnotatedSnippetPreview,
  RedInkCanvas,
  VerdictIconBadge,
} from './RedInkCanvas';

interface TeacherNotebookReviewModalProps {
  notebook: NotebookSubmission;
  teacherEmail: string;
  examPattern: ExamPatternConfig;
  gradingConfig: GradingConfig;
  teacherRules: TeacherRule[];
  onRuleCreated: (rule: TeacherRule) => void;
  onNotebookUpdated: (updated: NotebookSubmission) => void;
  onClose: () => void;
}

function getEffectiveMarks(it: EvaluationItem): number {
  if (typeof it.teacherMarks === 'number') return it.teacherMarks;
  if (typeof it.aiProposedMarks === 'number') return it.aiProposedMarks;
  return 0;
}

function computeTotalFinalMarks(items: EvaluationItem[]): number {
  return Number(items.reduce((sum, it) => sum + getEffectiveMarks(it), 0).toFixed(2));
}

function sortQueueItems(items: EvaluationItem[]): EvaluationItem[] {
  const rank = (it: EvaluationItem) => {
    if (it.aiVerdict === 'unreadable' || it.confidence < 0.7) return 0;
    if (it.aiVerdict === 'partial') return 1;
    if (it.aiVerdict === 'wrong') return 2;
    return 3;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

export const TeacherNotebookReviewModal: React.FC<TeacherNotebookReviewModalProps> = ({
  notebook,
  teacherEmail,
  examPattern,
  gradingConfig,
  teacherRules,
  onRuleCreated,
  onNotebookUpdated,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'canvas' | 'messages'>('queue');
  const [pages, setPages] = useState<NotebookPageData[]>([]);
  const [review, setReview] = useState<TeacherNotebookReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Fast verification queue state
  const [queueIdx, setQueueIdx] = useState(0);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [ovVerdict, setOvVerdict] = useState<AiVerdict>('partial');
  const [ovMarks, setOvMarks] = useState<string>('0');
  const [ovNote, setOvNote] = useState('');
  const [ovAddRule, setOvAddRule] = useState(false);
  const [ovRuleText, setOvRuleText] = useState('');
  const [showModelAns, setShowModelAns] = useState(false);

  // Re-evaluation & custom messaging state
  const [inconsistencyNotes, setInconsistencyNotes] = useState<string[]>([]);
  const [reevalChangedIds, setReevalChangedIds] = useState<string[]>([]);
  const [customMsgInstruction, setCustomMsgInstruction] = useState('');

  // Pre-grading calibration inputs (optional before AI runs)
  const [preMarksDraft, setPreMarksDraft] = useState<Record<string, string>>({});

  const refCatalog = useMemo(() => {
    const entries = getAllQuestionRefEntries(examPattern);
    return new Map(entries.map((e) => [e.questionRef, e]));
  }, [examPattern]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [pgs, rev] = await Promise.all([
        loadNotebookPagesFromFirestore(notebook.id),
        loadTeacherNotebookReview(notebook.id),
      ]);
      setPages(pgs);
      if (rev) {
        setReview({
          ...rev,
          items: sortQueueItems(rev.items),
        });
        if (rev.teacherPreMarks) {
          const mapped: Record<string, string> = {};
          Object.entries(rev.teacherPreMarks).forEach(([k, v]) => {
            mapped[k] = String(v);
          });
          setPreMarksDraft(mapped);
        }
      } else {
        setReview(null);
      }
    } catch {
      setErrorMsg('খাতার তথ্য লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  }, [notebook.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const items = review?.items || [];
  const activeItem = items[queueIdx] || null;

  const unverifiedCount = useMemo(
    () => items.filter((it) => it.teacherStatus === 'ai_proposed').length,
    [items]
  );

  const highConfCorrectUnverifiedCount = useMemo(
    () =>
      items.filter(
        (it) =>
          it.teacherStatus === 'ai_proposed' &&
          it.aiVerdict === 'correct' &&
          it.confidence >= 0.7
      ).length,
    [items]
  );

  const overriddenCount = useMemo(
    () => items.filter((it) => it.teacherStatus === 'teacher_overridden').length,
    [items]
  );

  const handleRunAiEvaluation = async () => {
    if (pages.length === 0) {
      setErrorMsg('মূল্যায়ন করার জন্য কোনো পৃষ্ঠার ছবি পাওয়া যায়নি।');
      return;
    }
    setBusyAction('ai');
    setErrorMsg('');
    setInfoMsg('');
    try {
      const parsedPreMarks: Record<string, number> = {};
      Object.entries(preMarksDraft).forEach(([k, v]) => {
        const n = Number(v);
        if (v.trim() !== '' && Number.isFinite(n) && n >= 0) {
          parsedPreMarks[k] = n;
        }
      });

      const res = await runAiEvaluateNotebook({
        pages,
        examPattern,
        gradingConfig,
        teacherRules,
      });

      const sorted = sortQueueItems(res.items);
      const nextReview: TeacherNotebookReview = {
        notebookId: notebook.id,
        items: sorted,
        aiTotalMarks: res.totalProposedMarks,
        finalTotalMarks: res.totalProposedMarks,
        totalMaxMarks: res.totalMaxMarks || notebook.totalMaxMarks,
        strengths: res.strengths,
        improvements: res.improvements,
        outOfBoundsWarnings: res.outOfBoundsWarnings,
        detectedPageMappings: res.detectedPageMappings,
        decisionLog: review?.decisionLog || [],
        teacherSummaryMsg: review?.teacherSummaryMsg || '',
        studentFeedbackMsg: review?.studentFeedbackMsg || '',
        guardianMessageMsg: review?.guardianMessageMsg || '',
        whatsappSent: review?.whatsappSent || false,
        whatsappSentAtIso: review?.whatsappSentAtIso,
        teacherPreMarks:
          Object.keys(parsedPreMarks).length > 0
            ? parsedPreMarks
            : review?.teacherPreMarks,
        approvedBy: teacherEmail,
      };

      const updatedNb = await markNotebookAiEvaluated(
        notebook,
        nextReview,
        gradingConfig.allowUnapprovedReturn
      );
      setReview(nextReview);
      setQueueIdx(0);
      onNotebookUpdated(updatedNb);
      setInfoMsg(
        gradingConfig.allowUnapprovedReturn
          ? 'AI মূল্যায়ন সম্পন্ন হয়েছে এবং প্রাথমিক ফলাফল শিক্ষার্থীর পাতায় দেখানো হয়েছে।'
          : 'AI প্রস্তাবিত লাল কালির মূল্যায়ন প্রস্তুত! এখন দ্রুত যাচাই-সারি থেকে প্রতিটি অংশ নিশ্চিত করুন।'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI মূল্যায়ন ব্যর্থ হয়েছে।');
    } finally {
      setBusyAction('');
    }
  };

  const persistReviewState = useCallback(async (nextRev: TeacherNotebookReview) => {
    setReview(nextRev);
    try {
      await saveTeacherNotebookReview(nextRev);
    } catch {
      setErrorMsg('সিদ্ধান্ত সংরক্ষণে সমস্যা হয়েছে, অনুগ্রহ করে ইন্টারনেট পরীক্ষা করুন।');
    }
  }, []);

  const advanceToNextUnverified = (updatedItems: EvaluationItem[], fromIdx: number) => {
    const nextIdx = updatedItems.findIndex(
      (it, idx) => idx > fromIdx && it.teacherStatus === 'ai_proposed'
    );
    if (nextIdx !== -1) {
      setQueueIdx(nextIdx);
      return;
    }
    const anyIdx = updatedItems.findIndex((it) => it.teacherStatus === 'ai_proposed');
    if (anyIdx !== -1) {
      setQueueIdx(anyIdx);
    } else if (fromIdx + 1 < updatedItems.length) {
      setQueueIdx(fromIdx + 1);
    }
  };

  const handleConfirmAiRight = useCallback(
    async (item: EvaluationItem) => {
      if (!review) return;
      const logEntry: TeacherDecisionLogEntry = {
        itemId: item.itemId,
        questionRef: item.questionRef,
        action: 'confirmed',
        prevVerdict: item.aiVerdict,
        newVerdict: item.aiVerdict,
        prevMarks: item.aiProposedMarks,
        newMarks: item.aiProposedMarks,
        note: 'শিক্ষক AI রায় ঠিক বলেছেন',
        timestampIso: new Date().toISOString(),
      };
      const updatedItems = review.items.map((it) =>
        it.itemId === item.itemId
          ? {
              ...it,
              teacherStatus: 'teacher_confirmed' as const,
              teacherVerdict: it.aiVerdict,
              teacherMarks: it.aiProposedMarks ?? 0,
            }
          : it
      );
      const nextRev: TeacherNotebookReview = {
        ...review,
        items: updatedItems,
        finalTotalMarks: computeTotalFinalMarks(updatedItems),
        decisionLog: [...review.decisionLog, logEntry],
      };
      setOverrideOpen(false);
      await persistReviewState(nextRev);
      advanceToNextUnverified(updatedItems, queueIdx);
    },
    [review, queueIdx, persistReviewState]
  );

  const handleOpenOverride = useCallback((item: EvaluationItem) => {
    setOvVerdict(item.teacherVerdict || item.aiVerdict);
    setOvMarks(String(getEffectiveMarks(item)));
    setOvNote(item.teacherNote || '');
    setOvAddRule(false);
    setOvRuleText('');
    setOverrideOpen(true);
  }, []);

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!review || !activeItem) return;

    const numericMarks = Math.max(
      0,
      Math.min(activeItem.maxMarks, Number(ovMarks) || 0)
    );
    const cleanMarks = ovVerdict === 'unreadable' ? 0 : Math.round(numericMarks * 4) / 4;

    // Immediately adjust red-ink annotations for this item
    const nextAnns: RedInkAnnotation[] = (activeItem.annotations || []).map((ann, i) => {
      if (i === 0) {
        return {
          ...ann,
          type:
            ovVerdict === 'correct'
              ? 'tick'
              : ovVerdict === 'wrong'
              ? 'cross'
              : ann.type,
          text: ovNote.trim() || ann.text,
          source: 'teacher',
        };
      }
      return ann;
    });

    if (nextAnns.length === 0) {
      nextAnns.push({
        id: `t_ov_${Date.now()}`,
        pageNumber: activeItem.pageNumber,
        type: ovVerdict === 'correct' ? 'tick' : ovVerdict === 'wrong' ? 'cross' : 'margin_note',
        box_2d: [180, 120, 260, 240],
        text: ovNote.trim() || 'শিক্ষকের সংশোধন',
        questionRef: activeItem.questionRef,
        source: 'teacher',
      });
    }

    const logEntry: TeacherDecisionLogEntry = {
      itemId: activeItem.itemId,
      questionRef: activeItem.questionRef,
      action: 'overridden',
      prevVerdict: activeItem.teacherVerdict || activeItem.aiVerdict,
      newVerdict: ovVerdict,
      prevMarks: getEffectiveMarks(activeItem),
      newMarks: cleanMarks,
      note: ovNote.trim(),
      timestampIso: new Date().toISOString(),
    };

    const updatedItems = review.items.map((it) =>
      it.itemId === activeItem.itemId
        ? {
            ...it,
            teacherStatus: 'teacher_overridden' as const,
            teacherVerdict: ovVerdict,
            teacherMarks: cleanMarks,
            teacherNote: ovNote.trim() || it.bengaliComment,
            annotations: nextAnns,
          }
        : it
    );

    if (ovAddRule && (ovRuleText.trim() || ovNote.trim())) {
      const rule: TeacherRule = {
        id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        questionRef: activeItem.questionRef,
        ruleText: (ovRuleText.trim() || ovNote.trim()).slice(0, 400),
        active: true,
        createdBy: teacherEmail,
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      };
      try {
        await saveTeacherRuleToFirestore(rule);
        onRuleCreated(rule);
      } catch {
        // non-blocking
      }
    }

    const nextRev: TeacherNotebookReview = {
      ...review,
      items: updatedItems,
      finalTotalMarks: computeTotalFinalMarks(updatedItems),
      decisionLog: [...review.decisionLog, logEntry],
    };

    setOverrideOpen(false);
    await persistReviewState(nextRev);
    advanceToNextUnverified(updatedItems, queueIdx);
  };

  const handleBatchApproveHighConfCorrect = async () => {
    if (!review) return;
    const logs: TeacherDecisionLogEntry[] = [];
    const updatedItems = review.items.map((it) => {
      if (it.teacherStatus === 'ai_proposed' && it.aiVerdict === 'correct' && it.confidence >= 0.7) {
        logs.push({
          itemId: it.itemId,
          questionRef: it.questionRef,
          action: 'batch_approved',
          prevVerdict: it.aiVerdict,
          newVerdict: it.aiVerdict,
          prevMarks: it.aiProposedMarks,
          newMarks: it.aiProposedMarks,
          note: 'উচ্চ-আত্মবিশ্বাসী সঠিক উত্তর একসঙ্গে অনুমোদিত',
          timestampIso: new Date().toISOString(),
        });
        return {
          ...it,
          teacherStatus: 'teacher_confirmed' as const,
          teacherVerdict: it.aiVerdict,
          teacherMarks: it.aiProposedMarks ?? 0,
        };
      }
      return it;
    });
    const nextRev: TeacherNotebookReview = {
      ...review,
      items: updatedItems,
      finalTotalMarks: computeTotalFinalMarks(updatedItems),
      decisionLog: [...review.decisionLog, ...logs],
    };
    await persistReviewState(nextRev);
    setInfoMsg(`${toBengaliDigits(logs.length)}টি সঠিক উত্তর একসঙ্গে অনুমোদিত হয়েছে।`);
  };

  const handleReevaluate = async () => {
    if (!review || pages.length === 0) return;
    setBusyAction('reevaluate');
    setErrorMsg('');
    setInfoMsg('');
    try {
      const res = await runAiReevaluateNotebook({
        pages,
        examPattern,
        gradingConfig,
        teacherRules,
        items: review.items,
      });

      const changedIds: string[] = [];
      const updatedMap = new Map(res.updatedItems.map((u) => [u.itemId, u]));
      const nextItems = review.items.map((it) => {
        const upd = updatedMap.get(it.itemId);
        if (!upd) return it;
        const isTeacherOverridden = it.teacherStatus === 'teacher_overridden';
        changedIds.push(it.itemId);
        return {
          ...it,
          teacherStatus: isTeacherOverridden
            ? ('teacher_overridden' as const)
            : ('reevaluated_changed' as const),
          teacherVerdict: isTeacherOverridden ? it.teacherVerdict : upd.updatedVerdict,
          teacherMarks: isTeacherOverridden ? it.teacherMarks : upd.updatedMarks,
          teacherNote: upd.updatedComment || it.teacherNote,
          reevalPreviousNote: upd.changedReason || it.bengaliComment,
        };
      });

      setReevalChangedIds(changedIds);
      setInconsistencyNotes(res.inconsistencyNotes || []);

      const nextRev: TeacherNotebookReview = {
        ...review,
        items: nextItems,
        finalTotalMarks: computeTotalFinalMarks(nextItems),
        decisionLog: [
          ...review.decisionLog,
          {
            itemId: 'reevaluate',
            questionRef: 'সমগ্র খাতা',
            action: 'reevaluated',
            prevVerdict: 'partial',
            newVerdict: 'partial',
            prevMarks: review.finalTotalMarks,
            newMarks: computeTotalFinalMarks(nextItems),
            note: `শিক্ষকের সংশোধন অনুযায়ী ${toBengaliDigits(changedIds.length)}টি অংশ পুনর্মূল্যায়ন`,
            timestampIso: new Date().toISOString(),
          },
        ],
      };
      await persistReviewState(nextRev);
      setInfoMsg(
        `পুনর্মূল্যায়ন সম্পন্ন! ${toBengaliDigits(changedIds.length)}টি অংশ হালনাগাদ করা হয়েছে।`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'পুনর্মূল্যায়ন ব্যর্থ হয়েছে।');
    } finally {
      setBusyAction('');
    }
  };

  const handleGenerateMessages = async () => {
    if (!review || unverifiedCount > 0) return;
    setBusyAction('messages');
    setErrorMsg('');
    try {
      const res = await runAiGenerateMessages({
        items: review.items,
        totalFinalMarks: review.finalTotalMarks,
        totalMaxMarks: review.totalMaxMarks,
        recipientType: notebook.recipientType,
        customInstruction: customMsgInstruction,
      });
      const nextRev: TeacherNotebookReview = {
        ...review,
        teacherSummaryMsg: res.teacherSummary,
        studentFeedbackMsg: res.studentFeedback,
        guardianMessageMsg: res.guardianMessage,
      };
      await persistReviewState(nextRev);
      setInfoMsg('তিনটি আলাদা বার্তা তৈরি হয়েছে — পাঠানোর আগে প্রয়োজনমতো সম্পাদনা করুন।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'বার্তা তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setBusyAction('');
    }
  };

  const handleApproveAndReturn = async () => {
    if (!review || unverifiedCount > 0) return;
    setBusyAction('approve');
    setErrorMsg('');
    try {
      const updatedRev: TeacherNotebookReview = {
        ...review,
        approvedBy: teacherEmail,
      };
      const updatedNb = await publishNotebookToStudent(notebook, updatedRev, false);
      setReview(updatedRev);
      onNotebookUpdated(updatedNb);
      setInfoMsg(
        'খাতাটি অনুমোদিত হয়েছে ও শিক্ষার্থীর "আমার খাতা" পাতায় সফলভাবে পাঠানো হয়েছে!'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'অনুমোদন সংরক্ষণ করা যায়নি।');
    } finally {
      setBusyAction('');
    }
  };

  const handleSendWhatsApp = async () => {
    if (!review || !review.guardianMessageMsg.trim()) return;
    const cleanMobile = notebook.studentMobile.replace(/[^0-9]/g, '');
    const waUrl = `https://wa.me/88${cleanMobile}?text=${encodeURIComponent(
      review.guardianMessageMsg
    )}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    const nextRev: TeacherNotebookReview = {
      ...review,
      whatsappSent: true,
      whatsappSentAtIso: new Date().toISOString(),
    };
    await persistReviewState(nextRev);
  };

  // Keyboard shortcuts in Verification Queue: Y = AI ঠিক, N = AI ভুল, ←/→ = prev/next
  useEffect(() => {
    if (activeTab !== 'queue' || !activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'y' || e.key === 'Y') {
        e.preventDefault();
        handleConfirmAiRight(activeItem);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleOpenOverride(activeItem);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setOverrideOpen(false);
        setQueueIdx((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setOverrideOpen(false);
        setQueueIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, activeItem, items.length, handleConfirmAiRight, handleOpenOverride]);

  const handleUpdatePageAnnotations = async (
    pageNumber: number,
    nextAnns: RedInkAnnotation[]
  ) => {
    if (!review) return;
    const nextAnnsByRef = new Map<string, RedInkAnnotation[]>();
    for (const a of nextAnns) {
      const key = a.questionRef || 'general';
      const arr = nextAnnsByRef.get(key) || [];
      arr.push(a);
      nextAnnsByRef.set(key, arr);
    }

    const updatedItems = review.items.map((it) => {
      if (it.pageNumber !== pageNumber) return it;
      const matched = nextAnns.filter((a) => a.questionRef === it.questionRef);
      return { ...it, annotations: matched };
    });

    // Attach any newly placed teacher annotations with custom questionRef to the first item on that page
    const assignedIds = new Set(updatedItems.flatMap((i) => i.annotations.map((a) => a.id)));
    const orphanAnns = nextAnns.filter((a) => !assignedIds.has(a.id));
    if (orphanAnns.length > 0 && updatedItems.length > 0) {
      const targetIdx = updatedItems.findIndex((i) => i.pageNumber === pageNumber);
      if (targetIdx !== -1) {
        updatedItems[targetIdx] = {
          ...updatedItems[targetIdx],
          annotations: [...updatedItems[targetIdx].annotations, ...orphanAnns],
        };
      }
    }

    await persistReviewState({
      ...review,
      items: updatedItems,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-w-6xl mx-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              শিক্ষার্থী: {notebook.studentName} · মোবাইল: {toBengaliDigits(notebook.studentMobile)} (
              {notebook.recipientType === 'self' ? 'নিজের নম্বর' : 'অভিভাবকের নম্বর'})
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {notebook.examTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {review && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-1.5 text-sm font-bold text-rose-800 dark:text-rose-200 tabular-nums">
                নম্বর: {toBengaliDigits(review.finalTotalMarks)} /{' '}
                {toBengaliDigits(review.totalMaxMarks)}
              </div>
            )}

            <button
              type="button"
              onClick={handleRunAiEvaluation}
              disabled={Boolean(busyAction) || loading}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2 text-xs sm:text-sm font-bold disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {busyAction === 'ai'
                ? 'AI দেখছে...'
                : review
                ? 'আবার AI দিয়ে দেখো'
                : 'AI দিয়ে দেখো'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'queue' as const, label: `যাচাই-সারি (${toBengaliDigits(items.length)})`, icon: CheckCheck },
              { id: 'canvas' as const, label: 'পুরো খাতা দেখো', icon: Eye },
              {
                id: 'messages' as const,
                label: 'মন্তব্য ও ফেরত',
                icon: MessageSquareText,
              },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-sm font-bold flex items-center gap-1.5 ${
                    activeTab === t.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {review && (
            <div className="text-xs font-bold">
              {unverifiedCount > 0 ? (
                <span className="text-amber-700 dark:text-amber-300">
                  বাকি যাচাই: {toBengaliDigits(unverifiedCount)}টি আইটেম
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-400">
                  সব আইটেম যাচাই সম্পন্ন ✓
                </span>
              )}
            </div>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-sm font-bold text-rose-800 dark:text-rose-200">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3.5 text-sm font-bold text-emerald-800 dark:text-emerald-200">
              {infoMsg}
            </div>
          )}

          {loading ? (
            <p className="py-12 text-center text-sm text-slate-500">খাতা লোড হচ্ছে...</p>
          ) : !review ? (
            <div className="space-y-6">
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-5 space-y-3">
                <h3 className="text-base font-bold text-indigo-950 dark:text-indigo-100">
                  এই খাতাটি এখনো AI দিয়ে মূল্যায়ন করা হয়নি
                </h3>
                <p className="text-sm text-indigo-900 dark:text-indigo-200">
                  উপরের &quot;AI দিয়ে দেখো&quot; বাটনে ক্লিক করলে Gemini লাল কালির চিহ্ন ও নম্বর প্রস্তাব করবে। চাইলে ক্যালিব্রেশন পরীক্ষার জন্য আগে নিজের অগ্রিম নম্বর নিচে লিখে রাখতে পারেন (ঐচ্ছিক)।
                </p>

                {/* Optional Teacher Pre-Grading Calibration input */}
                {pages.some((p) => p.questionRefs.length > 0) && (
                  <div className="pt-2 space-y-2">
                    <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      ঐচ্ছিক: AI চালানোর আগে শিক্ষকের অগ্রিম নম্বর (ক্যালিব্রেশন রিপোর্টের জন্য)
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {Array.from(new Set(pages.flatMap((p) => p.questionRefs))).map((qRef) => {
                        const info = refCatalog.get(qRef);
                        return (
                          <label
                            key={qRef}
                            className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 rounded-xl px-3 py-1.5 text-xs font-bold"
                          >
                            <span>{qRef}:</span>
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={info?.maxMarks || 10}
                              value={preMarksDraft[qRef] || ''}
                              onChange={(e) =>
                                setPreMarksDraft((prev) => ({ ...prev, [qRef]: e.target.value }))
                              }
                              placeholder={`/${toBengaliDigits(info?.maxMarks || 5)}`}
                              className="w-16 rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-center"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <RedInkCanvas
                pages={pages}
                totalMarksObtained={0}
                totalMaxMarks={notebook.totalMaxMarks}
                editable={false}
              />
            </div>
          ) : (
            <>
              {/* Out-of-bounds or page-mapping warnings */}
              {review.outOfBoundsWarnings.length > 0 && (
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    ছবির সীমা সতর্কতা ({toBengaliDigits(review.outOfBoundsWarnings.length)}টি দাগ বাদ দেওয়া হয়েছে):
                  </p>
                  {review.outOfBoundsWarnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              )}

              {review.detectedPageMappings.some((m) => m.needsTeacherConfirmation) && (
                <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-3.5 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                  <p className="font-bold">পৃষ্ঠা-প্রশ্ন শনাক্তকরণ নোট (শিক্ষক নিশ্চিত করুন):</p>
                  {review.detectedPageMappings
                    .filter((m) => m.needsTeacherConfirmation)
                    .map((m) => (
                      <p key={m.pageNumber}>
                        • পৃষ্ঠা {toBengaliDigits(m.pageNumber)} ({m.detectedRefs.join(', ') || 'অনির্ধারিত'}): {m.note}
                      </p>
                    ))}
                </div>
              )}

              {/* TAB 1: Fast Verification Queue */}
              {activeTab === 'queue' && (
                <div className="space-y-4">
                  {/* Queue Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        অগ্রগতি: {toBengaliDigits(items.length - unverifiedCount)} /{' '}
                        {toBengaliDigits(items.length)} যাচাইকৃত
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        শর্টকাট: <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border font-mono">Y</kbd> ঠিক ·{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border font-mono">N</kbd> ভুল ·{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border font-mono">←/→</kbd> আগে/পরে
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {highConfCorrectUnverifiedCount > 0 && (
                        <button
                          type="button"
                          onClick={handleBatchApproveHighConfCorrect}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-bold"
                        >
                          <CheckCheck className="w-4 h-4" />
                          সব ঠিক আছে ({toBengaliDigits(highConfCorrectUnverifiedCount)}টি সঠিক)
                        </button>
                      )}

                      {overriddenCount > 0 && (
                        <button
                          type="button"
                          onClick={handleReevaluate}
                          disabled={busyAction === 'reevaluate'}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 text-xs font-bold disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${
                              busyAction === 'reevaluate' ? 'animate-spin' : ''
                            }`}
                          />
                          {busyAction === 'reevaluate'
                            ? 'পুনর্মূল্যায়ন চলছে...'
                            : `পুনর্মূল্যায়ন করো (${toBengaliDigits(overriddenCount)})`}
                        </button>
                      )}
                    </div>
                  </div>

                  {inconsistencyNotes.length > 0 && (
                    <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                      <p className="font-bold">পুনর্মূল্যায়নে প্রাপ্ত অসংগতি (শিক্ষক দেখুন):</p>
                      {inconsistencyNotes.map((n, i) => (
                        <p key={i}>• {n}</p>
                      ))}
                    </div>
                  )}

                  {/* Quick Pill Strip of Items */}
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((it, idx) => {
                      const statusBg =
                        it.teacherStatus === 'teacher_confirmed'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-400'
                          : it.teacherStatus === 'teacher_overridden'
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-400'
                          : it.teacherStatus === 'reevaluated_changed'
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300';
                      return (
                        <button
                          key={it.itemId}
                          type="button"
                          onClick={() => {
                            setQueueIdx(idx);
                            setOverrideOpen(false);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${statusBg} ${
                            idx === queueIdx ? 'ring-2 ring-indigo-600 scale-[1.03]' : ''
                          }`}
                        >
                          {it.questionRef} ({toBengaliDigits(getEffectiveMarks(it))}/
                          {toBengaliDigits(it.maxMarks)})
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Item Verification Card */}
                  {activeItem && (
                    <div className="rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-5">
                      <div className="lg:col-span-5 space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                          <span>পৃষ্ঠা {toBengaliDigits(activeItem.pageNumber)}-এর অংশ</span>
                          <span>প্রশ্ন: {activeItem.questionRef}</span>
                        </div>
                        <AnnotatedSnippetPreview
                          page={pages.find((p) => p.pageNumber === activeItem.pageNumber) || pages[0]}
                          box_2d={activeItem.annotations?.[0]?.box_2d}
                          verdict={activeItem.teacherVerdict || activeItem.aiVerdict}
                        />
                        <button
                          type="button"
                          onClick={() => setActiveTab('canvas')}
                          className="w-full min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          পুরো পাতা বড় করে দেখুন
                        </button>
                      </div>

                      <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 text-xs font-bold">
                                {activeItem.questionRef} · {activeItem.chapterName}
                              </span>
                              <VerdictIconBadge
                                verdict={activeItem.teacherVerdict || activeItem.aiVerdict}
                              />
                              <span
                                className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                                  activeItem.confidence < 0.7 || activeItem.aiVerdict === 'unreadable'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                আত্মবিশ্বাস: {toBengaliDigits(Math.round(activeItem.confidence * 100))}%
                                {(activeItem.confidence < 0.7 || activeItem.aiVerdict === 'unreadable') &&
                                  ' · শিক্ষক দেখো'}
                              </span>
                            </div>

                            <span className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                              {toBengaliDigits(getEffectiveMarks(activeItem))} /{' '}
                              {toBengaliDigits(activeItem.maxMarks)}
                            </span>
                          </div>

                          {/* Teacher Status Badge */}
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-slate-500">অবস্থা:</span>
                            {activeItem.teacherStatus === 'ai_proposed' && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                                AI-প্রস্তাবিত
                              </span>
                            )}
                            {activeItem.teacherStatus === 'teacher_confirmed' && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                শিক্ষক-নিশ্চিত ✓
                              </span>
                            )}
                            {activeItem.teacherStatus === 'teacher_overridden' && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                                শিক্ষক-পরিবর্তিত
                              </span>
                            )}
                            {(activeItem.teacherStatus === 'reevaluated_changed' ||
                              reevalChangedIds.includes(activeItem.itemId)) && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                পুনর্মূল্যায়নে পরিবর্তিত
                              </span>
                            )}
                          </div>

                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-1 text-sm">
                            <p className="text-xs font-bold text-slate-500">খাতায় পড়া অংশ:</p>
                            <p className="text-slate-800 dark:text-slate-200 font-medium">
                              {activeItem.detectedText || 'কোনো লেখা শনাক্ত হয়নি'}
                            </p>
                          </div>

                          <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-3 space-y-1 text-sm">
                            <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                              মন্তব্য:
                            </p>
                            <p className="text-slate-800 dark:text-slate-200">
                              {activeItem.teacherNote || activeItem.bengaliComment}
                            </p>
                            {activeItem.reevalPreviousNote && (
                              <p className="text-xs text-amber-800 dark:text-amber-300 pt-1">
                                পুনর্মূল্যায়ন কারণ: {activeItem.reevalPreviousNote}
                              </p>
                            )}
                          </div>

                          {/* Model Answer Accordion */}
                          <div>
                            <button
                              type="button"
                              onClick={() => setShowModelAns((v) => !v)}
                              className="text-xs font-bold text-indigo-700 dark:text-indigo-400 hover:underline"
                            >
                              {showModelAns ? 'মডেল উত্তর লুকাও ▲' : 'সঠিক উত্তর ও ধাপ দেখুন ▼'}
                            </button>
                            {showModelAns && (
                              <div className="mt-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 text-xs space-y-1">
                                {refCatalog.get(activeItem.questionRef) ? (
                                  <>
                                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                                      সঠিক উত্তর: {refCatalog.get(activeItem.questionRef)?.modelAnswer}
                                    </p>
                                    {refCatalog
                                      .get(activeItem.questionRef)
                                      ?.solutionSteps.map((st, si) => (
                                        <p key={si}>• {st}</p>
                                      ))}
                                  </>
                                ) : (
                                  <p>সংশ্লিষ্ট প্রশ্নের মডেল উত্তর ব্যাংকের তালিকাভুক্ত।</p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Override Inline Form */}
                        {overrideOpen ? (
                          <form
                            onSubmit={handleSubmitOverride}
                            className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 p-4 space-y-3"
                          >
                            <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                              শিক্ষকের সঠিক রায় ও নম্বর দিন:
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-bold mb-1">সিদ্ধান্ত</label>
                                <select
                                  value={ovVerdict}
                                  onChange={(e) => {
                                    const v = e.target.value as AiVerdict;
                                    setOvVerdict(v);
                                    if (v === 'correct') setOvMarks(String(activeItem.maxMarks));
                                    if (v === 'wrong' || v === 'unreadable') setOvMarks('0');
                                  }}
                                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                                >
                                  <option value="correct">সঠিক</option>
                                  <option value="partial">আংশিক সঠিক</option>
                                  <option value="wrong">ভুল</option>
                                  <option value="unreadable">পড়া যায়নি</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-bold mb-1">
                                  সঠিক নম্বর (সর্বোচ্চ {toBengaliDigits(activeItem.maxMarks)})
                                </label>
                                <input
                                  type="number"
                                  step="0.25"
                                  min={0}
                                  max={activeItem.maxMarks}
                                  value={ovMarks}
                                  onChange={(e) => setOvMarks(e.target.value)}
                                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-xs font-bold mb-1">
                                ১ লাইনের কারণ / মন্তব্য
                              </label>
                              <input
                                type="text"
                                required
                                value={ovNote}
                                onChange={(e) => setOvNote(e.target.value)}
                                placeholder="যেমন: ২য় ধাপের পদ্ধতি সঠিক, তাই ২ নম্বর প্রাপ্য"
                                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                              />
                            </div>

                            <label className="flex items-start gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={ovAddRule}
                                onChange={(e) => setOvAddRule(e.target.checked)}
                                className="w-4 h-4 mt-0.5 rounded accent-emerald-700"
                              />
                              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                                <BookmarkPlus className="w-3.5 h-3.5 text-emerald-700" />
                                এই সংশোধনটি ভবিষ্যতের জন্য স্থায়ী নিয়ম হিসেবে &quot;নির্দেশনা ভান্ডারে&quot; যোগ করো
                              </span>
                            </label>

                            {ovAddRule && (
                              <input
                                type="text"
                                value={ovRuleText}
                                onChange={(e) => setOvRuleText(e.target.value)}
                                placeholder="স্থায়ী নিয়ম লিখুন (খালি রাখলে উপরের মন্তব্যই সংরক্ষণ হবে)"
                                className="w-full min-h-[38px] rounded-xl border border-emerald-400 bg-white dark:bg-slate-900 px-3 text-xs"
                              />
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setOverrideOpen(false)}
                                className="min-h-[38px] px-4 rounded-xl border border-slate-300 text-xs font-bold"
                              >
                                বাতিল
                              </button>
                              <button
                                type="submit"
                                className="min-h-[38px] px-4 rounded-xl bg-rose-700 text-white text-xs font-bold"
                              >
                                সংশোধন সংরক্ষণ করো
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleConfirmAiRight(activeItem)}
                                className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-sm font-bold"
                              >
                                <Check className="w-4 h-4" />
                                AI ঠিক (Y)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenOverride(activeItem)}
                                className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white px-4 py-2 text-sm font-bold"
                              >
                                <X className="w-4 h-4" />
                                AI ভুল (N)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQueueIdx((i) => Math.min(items.length - 1, i + 1))
                                }
                                className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm font-bold"
                              >
                                <Clock className="w-4 h-4" />
                                পরে দেখব
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={queueIdx <= 0}
                                onClick={() => setQueueIdx((i) => Math.max(0, i - 1))}
                                className="min-h-[38px] w-9 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                                aria-label="আগের প্রশ্ন"
                              >
                                <ArrowLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={queueIdx >= items.length - 1}
                                onClick={() => setQueueIdx((i) => Math.min(items.length - 1, i + 1))}
                                className="min-h-[38px] w-9 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                                aria-label="পরের প্রশ্ন"
                              >
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Full Canvas Inspector */}
              {activeTab === 'canvas' && (
                <div className="space-y-4">
                  <RedInkCanvas
                    pages={pages}
                    items={review.items}
                    totalMarksObtained={review.finalTotalMarks}
                    totalMaxMarks={review.totalMaxMarks}
                    editable={true}
                    onUpdateAnnotations={handleUpdatePageAnnotations}
                    fileNamePrefix={`asr-teacher-${notebook.id}`}
                  />
                </div>
              )}

              {/* TAB 3: 3 Feedback Messages + Approval + WhatsApp */}
              {activeTab === 'messages' && (
                <div className="space-y-5">
                  {unverifiedCount > 0 && (
                    <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                        মন্তব্য তৈরি ও শিক্ষার্থীকে পাঠাতে আগে {toBengaliDigits(unverifiedCount)}টি আইটেম যাচাই করো।
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('queue')}
                        className="min-h-[38px] rounded-xl bg-amber-600 text-white px-4 py-1.5 text-xs font-bold"
                      >
                        যাচাই-সারিতে ফিরুন
                      </button>
                    </div>
                  )}

                  {/* Generate Messages Controls */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          যাচাইকৃত ফলাফল থেকে ৩টি আলাদা বার্তা তৈরি করুন
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          প্রাপক ধরন: {notebook.recipientType === 'self' ? 'শিক্ষার্থীর নিজের নম্বর' : 'অভিভাবকের নম্বর'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={unverifiedCount > 0 || busyAction === 'messages'}
                        onClick={handleGenerateMessages}
                        className="tap-target inline-flex items-center gap-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                      >
                        <Sparkles className="w-4 h-4" />
                        {busyAction === 'messages'
                          ? 'মন্তব্য লেখা হচ্ছে...'
                          : review.studentFeedbackMsg
                          ? 'পুনরায় লেখো'
                          : 'মন্তব্য তৈরি করো'}
                      </button>
                    </div>

                    <input
                      type="text"
                      value={customMsgInstruction}
                      onChange={(e) => setCustomMsgInstruction(e.target.value)}
                      placeholder="ঐচ্ছিক নির্দেশনা (যেমন: আরও সংক্ষিপ্ত করো / ভগ্নাংশে বিশেষ জোর দাও)"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm"
                    />
                  </div>

                  {/* 3 Editable Textboxes */}
                  <div className="grid grid-cols-1 gap-4">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-2 bg-slate-50/50 dark:bg-slate-800/30">
                      <label className="block text-sm font-bold text-slate-800 dark:text-slate-200">
                        (ক) শিক্ষকের জন্য সারাংশ (শুধু শিক্ষক দেখবেন — শিক্ষার্থী বা অভিভাবক দেখবেন না)
                      </label>
                      <textarea
                        rows={3}
                        value={review.teacherSummaryMsg}
                        onChange={(e) =>
                          setReview({ ...review, teacherSummaryMsg: e.target.value })
                        }
                        onBlur={() => persistReviewState(review)}
                        placeholder="মোট নম্বর, AI কতটিতে ঠিক ছিল, শিক্ষক কতটি বদলেছেন..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm"
                      />
                    </div>

                    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 p-4 space-y-2 bg-emerald-50/40 dark:bg-emerald-950/20">
                      <label className="block text-sm font-bold text-emerald-900 dark:text-emerald-200">
                        (খ) শিক্ষার্থীর জন্য মন্তব্য (উৎসাহমূলক ও ভুল-সংশোধন নির্দেশিকাসহ)
                      </label>
                      <textarea
                        rows={5}
                        value={review.studentFeedbackMsg}
                        onChange={(e) =>
                          setReview({ ...review, studentFeedbackMsg: e.target.value })
                        }
                        onBlur={() => persistReviewState(review)}
                        placeholder="১টি ভালো দিক, সর্বোচ্চ ৫টি উন্নতির পয়েন্ট ও ভুল-সংশোধন অনুশীলন..."
                        className="w-full rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-950 p-3 text-sm"
                      />
                    </div>

                    <div className="rounded-2xl border border-sky-200 dark:border-sky-800 p-4 space-y-2 bg-sky-50/40 dark:bg-sky-950/20">
                      <label className="block text-sm font-bold text-sky-900 dark:text-sky-200">
                        (গ) {notebook.recipientType === 'self' ? 'শিক্ষার্থীর জন্য বার্তা (WhatsApp)' : 'অভিভাবকের জন্য বার্তা (WhatsApp)'}
                      </label>
                      <textarea
                        rows={4}
                        value={review.guardianMessageMsg}
                        onChange={(e) =>
                          setReview({ ...review, guardianMessageMsg: e.target.value })
                        }
                        onBlur={() => persistReviewState(review)}
                        placeholder="সংক্ষিপ্ত, ভদ্র ও দোষারোপহীন বার্তা..."
                        className="w-full rounded-xl border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 p-3 text-sm"
                      />
                    </div>
                  </div>

                  {/* Final Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      disabled={unverifiedCount > 0 || busyAction === 'approve'}
                      onClick={handleApproveAndReturn}
                      className="tap-target inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3.5 text-sm sm:text-base font-bold shadow-sm disabled:opacity-50"
                    >
                      <Send className="w-5 h-5" />
                      {busyAction === 'approve'
                        ? 'পাঠানো হচ্ছে...'
                        : unverifiedCount > 0
                        ? `অনুমোদন ও ফেরত (আগে ${toBengaliDigits(unverifiedCount)}টি যাচাই করুন)`
                        : 'অনুমোদন ও শিক্ষার্থীকে ফেরত পাঠাও'}
                    </button>

                    <button
                      type="button"
                      disabled={!review.guardianMessageMsg.trim()}
                      onClick={handleSendWhatsApp}
                      className="tap-target inline-flex items-center gap-2 rounded-2xl border border-emerald-600 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-5 py-3 text-sm font-bold disabled:opacity-40"
                    >
                      <ExternalLink className="w-4 h-4" />
                      {review.whatsappSent ? 'আবার WhatsApp-এ খুলুন ✓' : 'WhatsApp-এ পাঠাও'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
