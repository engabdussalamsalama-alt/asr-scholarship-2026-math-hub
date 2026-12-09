import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  ImagePlus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  loadNotebookPagesFromFirestore,
  loadStudentNotebooksFromFirestore,
  submitNotebookToFirestore,
} from '../services/firebase';
import {
  ExamPatternConfig,
  NotebookPageData,
  NotebookSubmission,
  StudentProfile,
} from '../types';
import { formatDateBengali, toBengaliDigits } from '../utils/bengali';
import { processNotebookPhoto } from '../utils/imageUtils';
import {
  estimateTotalMaxMarks,
  getAllQuestionRefEntries,
} from '../utils/questionRefs';
import { RedInkCanvas, VerdictIconBadge } from './RedInkCanvas';

interface DraftPage {
  localId: string;
  pageNumber: number;
  imageDataUrl: string;
  width: number;
  height: number;
  warnings: string[];
  questionRefs: string[];
  autoDetect: boolean;
}

interface StudentNotebookPageProps {
  profile: StudentProfile;
  examPattern: ExamPatternConfig;
  isTeacherPreview?: boolean;
  onBackHome: () => void;
  onStartWrongDrill: (wrongQuestionIds: string[]) => void;
}

export const StudentNotebookPage: React.FC<StudentNotebookPageProps> = ({
  profile,
  examPattern,
  isTeacherPreview = false,
  onBackHome,
  onStartWrongDrill,
}) => {
  const [subTab, setSubTab] = useState<'submit' | 'list'>('submit');
  const [examTitle, setExamTitle] = useState('সৃজনশীল ও সংক্ষিপ্ত লিখিত অনুশীলন');
  const [draftPages, setDraftPages] = useState<DraftPage[]>([]);
  const [activeRefSearch, setActiveRefSearch] = useState('');
  const [processingImg, setProcessingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const [notebooks, setNotebooks] = useState<NotebookSubmission[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedNotebook, setSelectedNotebook] = useState<NotebookSubmission | null>(null);
  const [selectedPages, setSelectedPages] = useState<NotebookPageData[]>([]);
  const [loadingPages, setLoadingPages] = useState(false);

  const allEntries = useMemo(() => getAllQuestionRefEntries(examPattern), [examPattern]);

  const quickRefOptions = useMemo(() => {
    const q = activeRefSearch.trim().toLowerCase();
    const list = allEntries.filter(
      (e) => e.questionRef.startsWith('C') || e.questionRef.startsWith('S')
    );
    if (!q) return list.slice(0, 36);
    return allEntries
      .filter(
        (e) =>
          e.questionRef.toLowerCase().includes(q) ||
          e.displayLabel.toLowerCase().includes(q) ||
          e.chapterName.toLowerCase().includes(q)
      )
      .slice(0, 36);
  }, [allEntries, activeRefSearch]);

  const fetchMyNotebooks = async () => {
    setLoadingList(true);
    try {
      const list = await loadStudentNotebooksFromFirestore(profile.uid, profile.recoveryKey);
      setNotebooks(list);
    } catch {
      // ignore if offline or unauthenticated preview
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchMyNotebooks();
  }, [profile.uid, profile.recoveryKey]);

  const handleFilePick = async (files: FileList | null, replacePageIdx?: number) => {
    if (!files || files.length === 0) return;
    setSubmitError('');
    setProcessingImg(true);
    try {
      const nextList = [...draftPages];
      for (let i = 0; i < files.length; i++) {
        if (nextList.length >= 12 && replacePageIdx === undefined) break;
        const processed = await processNotebookPhoto(files[i]);
        if (replacePageIdx !== undefined && i === 0 && nextList[replacePageIdx]) {
          nextList[replacePageIdx] = {
            ...nextList[replacePageIdx],
            imageDataUrl: processed.dataUrl,
            width: processed.width,
            height: processed.height,
            warnings: processed.warnings,
          };
        } else {
          nextList.push({
            localId: `pg_${Date.now()}_${i}`,
            pageNumber: nextList.length + 1,
            imageDataUrl: processed.dataUrl,
            width: processed.width,
            height: processed.height,
            warnings: processed.warnings,
            questionRefs: [],
            autoDetect: true,
          });
        }
      }
      setDraftPages(nextList.map((p, idx) => ({ ...p, pageNumber: idx + 1 })));
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'ছবি প্রক্রিয়াকরণে সমস্যা হয়েছে।'
      );
    } finally {
      setProcessingImg(false);
    }
  };

  const togglePageQuestionRef = (pageIdx: number, qRef: string) => {
    setDraftPages((prev) =>
      prev.map((p, idx) => {
        if (idx !== pageIdx) return p;
        const exists = p.questionRefs.includes(qRef);
        const nextRefs = exists
          ? p.questionRefs.filter((r) => r !== qRef)
          : [...p.questionRefs, qRef];
        return {
          ...p,
          questionRefs: nextRefs,
          autoDetect: nextRefs.length === 0,
        };
      })
    );
  };

  const handleSubmitNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');

    if (isTeacherPreview) {
      setSubmitError(
        'আপনি এখন শিক্ষক প্রিভিউ মোডে আছেন। খাতা জমা পরীক্ষা করতে লগআউট করে শিক্ষার্থী হিসেবে প্রবেশ করুন।'
      );
      return;
    }

    if (draftPages.length === 0) {
      setSubmitError('কমপক্ষে ১টি হাতে লেখা খাতার ছবি যোগ করো।');
      return;
    }

    setSubmitting(true);
    try {
      const notebookId = `nb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const totalMax = estimateTotalMaxMarks(
        draftPages.map((p) => p.questionRefs),
        examPattern
      );
      const created = await submitNotebookToFirestore({
        id: notebookId,
        studentUid: profile.uid,
        studentMobile: profile.mobile,
        recoveryKey: profile.recoveryKey,
        studentName: profile.name,
        recipientType: profile.mobileOwner === 'self' ? 'self' : 'guardian',
        examTitle: examTitle.trim() || 'হাতে লেখা খাতা অনুশীলন',
        totalMaxMarks: totalMax || 24,
        pages: draftPages.map((p) => ({
          pageId: `page_${p.pageNumber}`,
          pageNumber: p.pageNumber,
          questionRefs: p.questionRefs,
          imageDataUrl: p.imageDataUrl,
          width: p.width,
          height: p.height,
        })),
      });

      setNotebooks((prev) => [created, ...prev]);
      setDraftPages([]);
      setSubmitSuccess(
        'তোমার খাতা সফলভাবে জমা হয়েছে! শিক্ষক যাচাই করে নম্বর ও লাল কালির মন্তব্য দিলে এখানেই দেখতে পাবে।'
      );
      setSubTab('list');
    } catch {
      setSubmitError(
        'খাতা জমা দিতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করো।'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenNotebookDetail = async (nb: NotebookSubmission) => {
    setSelectedNotebook(nb);
    setLoadingPages(true);
    try {
      const pgs = await loadNotebookPagesFromFirestore(nb.id);
      setSelectedPages(pgs);
    } catch {
      setSelectedPages([]);
    } finally {
      setLoadingPages(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            আমার হাতে লেখা খাতা জমা ও মূল্যায়ন
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            খাতায় সমাধান লিখে ছবি তুলে জমা দাও — শিক্ষকের লাল কালির দাগ ও নম্বর সরাসরি এখানে দেখতে পাবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setSubTab('submit');
                setSelectedNotebook(null);
              }}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold ${
                subTab === 'submit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              নতুন খাতা জমা দাও
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('list');
                fetchMyNotebooks();
              }}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold ${
                subTab === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              আমার খাতা ({toBengaliDigits(notebooks.length)})
            </button>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-bold"
          >
            হোমে ফিরি
          </button>
        </div>
      </div>

      {subTab === 'submit' ? (
        <div className="space-y-6">
          {/* Visual 4-Card Photo Guide (Inline SVG) */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Camera className="w-5 h-5 text-emerald-600" />
              খাতার ছবি তোলার ৪টি সহজ নিয়ম
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Guide 1 */}
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3.5 flex items-start gap-3">
                <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
                  <rect x="10" y="6" width="44" height="52" rx="4" fill="#ffffff" stroke="#0f766e" strokeWidth="2.5" />
                  <line x1="18" y1="20" x2="46" y2="20" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="18" y1="30" x2="42" y2="30" stroke="#1e3a8a" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="18" y1="40" x2="38" y2="40" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">সাদা কাগজ ও কালো/নীল কলম</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    হালকা পেন্সিল নয়, স্পষ্ট কলমে লিখো।
                  </p>
                </div>
              </div>

              {/* Guide 2 */}
              <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 p-3.5 flex items-start gap-3">
                <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
                  <circle cx="32" cy="24" r="10" fill="#f59e0b" />
                  <g stroke="#f59e0b" strokeWidth="3" strokeLinecap="round">
                    <line x1="32" y1="6" x2="32" y2="11" />
                    <line x1="16" y1="16" x2="20" y2="19" />
                    <line x1="48" y1="16" x2="44" y2="19" />
                  </g>
                  <rect x="14" y="38" width="36" height="20" rx="3" fill="#ffffff" stroke="#0284c7" strokeWidth="2.5" />
                </svg>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">ছায়াবিহীন উজ্জ্বল আলো</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    দিনের আলোয় বা বাতির নিচে ছায়া এড়িয়ে তোলো।
                  </p>
                </div>
              </div>

              {/* Guide 3 */}
              <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-3.5 flex items-start gap-3">
                <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
                  <rect x="14" y="10" width="36" height="44" rx="4" fill="#ffffff" stroke="#4338ca" strokeWidth="2.5" />
                  <path d="M22 18 H42 M22 28 H42 M22 38 H36" stroke="#4338ca" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="48" cy="48" r="9" fill="#10b981" />
                  <path d="M44 48 L47 51 L53 45" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">ওপর থেকে সোজা ছবি</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    ক্যামেরা খাতার ঠিক ওপরে সোজা রাখো, বাঁকা করবে না।
                  </p>
                </div>
              </div>

              {/* Guide 4 */}
              <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 flex items-start gap-3">
                <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
                  <rect x="12" y="8" width="40" height="48" rx="4" fill="#ffffff" stroke="#b45309" strokeWidth="2.5" />
                  <rect x="16" y="14" width="24" height="12" rx="3" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
                  <text x="28" y="23" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#92400e">C05-ক</text>
                  <line x1="18" y1="36" x2="44" y2="36" stroke="#64748b" strokeWidth="2" />
                  <line x1="18" y1="44" x2="40" y2="44" stroke="#64748b" strokeWidth="2" />
                </svg>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">প্রশ্ন নম্বর স্পষ্ট লিখো</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    প্রতিটি উত্তরের পাশে যেমন C05-ক বা ১(ক) স্পষ্ট লিখো।
                  </p>
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmitNotebook}
            className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
          >
            <div>
              <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                খাতার শিরোনাম (যে পরীক্ষার বা অনুশীলনের উত্তর)
              </label>
              <input
                type="text"
                required
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 text-sm sm:text-base"
                placeholder="যেমন: মডেল টেস্ট ১ — সৃজনশীল অংশ"
              />
            </div>

            {/* Add page buttons */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="tap-target cursor-pointer inline-flex items-center gap-2 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 px-5 py-3 text-sm font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100">
                <Camera className="w-5 h-5" />
                {processingImg ? 'ছবি যাচাই হচ্ছে...' : 'ক্যামেরায় ছবি তোলো / গ্যালারি থেকে বেছে নাও (+ পৃষ্ঠা)'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleFilePick(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                সর্বোচ্চ ১২ পৃষ্ঠা ({toBengaliDigits(draftPages.length)}/১২ যুক্ত হয়েছে)
              </span>
            </div>

            {submitError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-sm font-bold text-rose-800 dark:text-rose-200">
                {submitError}
              </div>
            )}

            {/* Uploaded Draft Pages */}
            {draftPages.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    যুক্ত করা পৃষ্ঠাগুলো ও প্রশ্ন নির্বাচন
                  </h3>
                  <input
                    type="text"
                    value={activeRefSearch}
                    onChange={(e) => setActiveRefSearch(e.target.value)}
                    placeholder="প্রশ্ন খুঁজুন (যেমন: C05, S12, শতকরা)..."
                    className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs w-64"
                  />
                </div>

                {draftPages.map((pg, idx) => (
                  <div
                    key={pg.localId}
                    className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 grid grid-cols-1 md:grid-cols-12 gap-4"
                  >
                    <div className="md:col-span-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">
                          পৃষ্ঠা {toBengaliDigits(pg.pageNumber)}
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="cursor-pointer text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline flex items-center gap-1">
                            <ImagePlus className="w-3.5 h-3.5" />
                            আবার তোলো
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                handleFilePick(e.target.files, idx);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPages((prev) =>
                                prev
                                  .filter((_, i) => i !== idx)
                                  .map((item, j) => ({ ...item, pageNumber: j + 1 }))
                              )
                            }
                            className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            বাদ দাও
                          </button>
                        </div>
                      </div>
                      <img
                        src={pg.imageDataUrl}
                        alt={`পৃষ্ঠা ${toBengaliDigits(pg.pageNumber)}`}
                        className="w-full max-h-56 object-contain rounded-xl border border-slate-300 dark:border-slate-700 bg-white"
                      />
                    </div>

                    <div className="md:col-span-8 space-y-3">
                      {pg.warnings.length > 0 && (
                        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 p-3 space-y-1 text-xs font-bold text-amber-900 dark:text-amber-200">
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>ছবির মান সতর্কতা — চাইলে ওপর থেকে "আবার তোলো" টিপতে পারো:</span>
                          </div>
                          {pg.warnings.map((w, wi) => (
                            <p key={wi} className="pl-5">• {w}</p>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            এই পৃষ্ঠায় কোন কোন প্রশ্ন লিখেছো? (বেছে নাও অথবা ফাঁকা রাখলে AI খুঁজে নেবে)
                          </span>
                          {pg.questionRefs.length > 0 && (
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              নির্বাচিত: {pg.questionRefs.join(', ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          {quickRefOptions.map((entry) => {
                            const selected = pg.questionRefs.includes(entry.questionRef);
                            return (
                              <button
                                key={entry.questionRef}
                                type="button"
                                onClick={() => togglePageQuestionRef(idx, entry.questionRef)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                  selected
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                                }`}
                                title={entry.chapterName}
                              >
                                {entry.questionRef}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Clear Notice */}
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-3.5 text-xs sm:text-sm text-sky-950 dark:text-sky-200 flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
              <span>
                জমা দেওয়া খাতা প্রাথমিক মূল্যায়নের জন্য AI দিয়ে দেখা হতে পারে এবং শিক্ষক চূড়ান্ত নম্বর দেবেন।
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || processingImg || draftPages.length === 0}
              className="tap-target w-full rounded-2xl py-3.5 px-6 font-bold text-base shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Send className="w-5 h-5" />
              {submitting ? 'খাতা পাঠানো হচ্ছে...' : 'শিক্ষকের কাছে খাতা জমা দাও'}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-5">
          {submitSuccess && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{submitSuccess}</span>
            </div>
          )}

          {selectedNotebook ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => setSelectedNotebook(null)}
                className="tap-target inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:underline"
              >
                <ArrowRight className="w-4 h-4 rotate-180" />
                সব খাতার তালিকায় ফিরে যাই
              </button>

              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                        {selectedNotebook.examTitle}
                      </h2>
                      {selectedNotebook.isTeacherApproved ? (
                        <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                          শিক্ষক-অনুমোদিত ✓
                        </span>
                      ) : selectedNotebook.isProvisionalAiReturned ? (
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold">
                          প্রাথমিক মূল্যায়ন (AI)
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold">
                          শিক্ষকের যাচাইয়ের অপেক্ষায়
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      জমা দেওয়ার সময়: {formatDateBengali(selectedNotebook.createdAtIso)}
                    </p>
                  </div>

                  {(selectedNotebook.isTeacherApproved || selectedNotebook.isProvisionalAiReturned) && (
                    <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-5 py-2.5 text-center">
                      <p className="text-xs font-bold text-rose-700 dark:text-rose-300">প্রাপ্ত নম্বর</p>
                      <p className="text-2xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                        {toBengaliDigits(selectedNotebook.approvedMarks)} /{' '}
                        {toBengaliDigits(selectedNotebook.totalMaxMarks)}
                      </p>
                    </div>
                  )}
                </div>

                {/* Student feedback message (খ) */}
                {(selectedNotebook.isTeacherApproved || selectedNotebook.isProvisionalAiReturned) &&
                  selectedNotebook.approvedFeedbackForStudent && (
                    <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4 space-y-2">
                      <h3 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
                        {selectedNotebook.isTeacherApproved
                          ? 'শিক্ষকের পরামর্শ ও মূল্যায়ন মন্তব্য'
                          : 'প্রাথমিক মূল্যায়ন মন্তব্য (শিক্ষক পরে চূড়ান্ত করবেন)'}
                      </h3>
                      <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                        {selectedNotebook.approvedFeedbackForStudent}
                      </p>

                      {selectedNotebook.approvedWrongQuestionIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onStartWrongDrill(selectedNotebook.approvedWrongQuestionIds)}
                          className="tap-target mt-2 inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-sm font-bold"
                        >
                          <RefreshCw className="w-4 h-4" />
                          ভুল প্রশ্নগুলো ভুল-সংশোধন মোডে আবার অনুশীলন করো ({toBengaliDigits(selectedNotebook.approvedWrongQuestionIds.length)}টি)
                        </button>
                      )}
                    </div>
                  )}

                {/* Per-item approved marks */}
                {(selectedNotebook.isTeacherApproved || selectedNotebook.isProvisionalAiReturned) &&
                  selectedNotebook.approvedItemSummaries.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        প্রশ্নভিত্তিক নম্বর ও মন্তব্য
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {selectedNotebook.approvedItemSummaries.map((item, idx) => (
                          <div
                            key={`${item.questionRef}_${idx}`}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm">
                                প্রশ্ন {item.questionRef} · {item.chapterName}
                              </span>
                              <div className="flex items-center gap-2">
                                <VerdictIconBadge verdict={item.verdict} />
                                <span className="text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                                  {toBengaliDigits(item.marks)}/{toBengaliDigits(item.maxMarks)}
                                </span>
                              </div>
                            </div>
                            {item.comment && (
                              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                                {item.comment}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Red-ink annotated pages viewer */}
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    খাতার পাতা {(selectedNotebook.isTeacherApproved || selectedNotebook.isProvisionalAiReturned) ? '(লাল কালির দাগ ও ডাউনলোড)' : ''}
                  </h3>
                  {loadingPages ? (
                    <p className="text-sm text-slate-500 py-6 text-center">খাতার পৃষ্ঠা লোড হচ্ছে...</p>
                  ) : (
                    <RedInkCanvas
                      pages={selectedPages}
                      staticAnnotations={
                        selectedNotebook.isTeacherApproved || selectedNotebook.isProvisionalAiReturned
                          ? selectedNotebook.approvedAnnotations
                          : []
                      }
                      totalMarksObtained={selectedNotebook.approvedMarks}
                      totalMaxMarks={selectedNotebook.totalMaxMarks}
                      editable={false}
                      fileNamePrefix={`asr-khata-${selectedNotebook.id}`}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : loadingList ? (
            <p className="text-sm text-slate-500 py-10 text-center">তোমার খাতাগুলো লোড হচ্ছে...</p>
          ) : notebooks.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <FileCheck2 className="w-10 h-10 mx-auto text-slate-400" />
              <p className="text-base font-bold text-slate-800 dark:text-slate-200">
                তুমি এখনো কোনো হাতে লেখা খাতা জমা দাওনি।
              </p>
              <button
                type="button"
                onClick={() => setSubTab('submit')}
                className="tap-target rounded-xl px-5 py-2.5 text-sm font-bold"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                প্রথম খাতা জমা দাও
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {notebooks.map((nb) => (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => handleOpenNotebookDetail(nb)}
                  className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:border-emerald-500 transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {nb.examTitle}
                    </h3>
                    {nb.isTeacherApproved ? (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold shrink-0">
                        অনুমোদিত ✓
                      </span>
                    ) : nb.isProvisionalAiReturned ? (
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold shrink-0">
                        প্রাথমিক মূল্যায়ন
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold shrink-0">
                        <Clock className="w-3 h-3" />
                        অপেক্ষমাণ
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    পৃষ্ঠা: {toBengaliDigits(nb.pageCount)}টি · {formatDateBengali(nb.createdAtIso)}
                  </p>
                  {(nb.isTeacherApproved || nb.isProvisionalAiReturned) && (
                    <p className="text-sm font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                      নম্বর: {toBengaliDigits(nb.approvedMarks)} / {toBengaliDigits(nb.totalMaxMarks)}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
