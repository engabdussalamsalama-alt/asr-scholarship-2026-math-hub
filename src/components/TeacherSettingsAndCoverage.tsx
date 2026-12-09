import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ClipboardCheck,
  Inbox,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import { DEFAULT_CONFIG, isExamPatternComplete } from '../config/appConfig';
import { CHAPTERS } from '../data/chapters';
import {
  ALL_QUESTIONS,
  CREATIVE_QUESTIONS,
  FILL_QUESTIONS,
  MCQ_QUESTIONS,
  SHORT_QUESTIONS,
  validateQuestionBankIntegrity,
} from '../data/questions';
import {
  DEFAULT_GRADING_CONFIG,
  deleteTeacherRuleFromFirestore,
  loadAllExamResultsForTeacher,
  loadAllStudentsForTeacher,
  loadGradingConfigFromFirestore,
  loadTeacherRulesFromFirestore,
  saveGradingConfigToFirestore,
  savePublicConfigToFirestore,
  saveTeacherEmailsToFirestore,
  saveTeacherRuleToFirestore,
} from '../services/firebase';
import { AppConfig, ExamResultRecord, GradingConfig, StudentProfile, TeacherRule } from '../types';
import { formatDateBengali, toBengaliDigits, toEnglishDigits, validateBdMobile } from '../utils/bengali';

interface TeacherSettingsAndCoverageProps {
  teacherEmail: string;
  config: AppConfig;
  onSaveConfig: (next: AppConfig) => void;
  onBackHome: () => void;
  onOpenInbox?: () => void;
}

export const TeacherSettingsAndCoverage: React.FC<TeacherSettingsAndCoverageProps> = ({
  teacherEmail,
  config,
  onSaveConfig,
  onBackHome,
  onOpenInbox,
}) => {
  const [tab, setTab] = useState<'students' | 'coverage' | 'settings'>('students');
  const [draft, setDraft] = useState<AppConfig>(config);
  const [gradingDraft, setGradingDraft] = useState<GradingConfig>(DEFAULT_GRADING_CONFIG);
  const [teacherRules, setTeacherRules] = useState<TeacherRule[]>([]);
  const [newRuleRef, setNewRuleRef] = useState('সকল প্রশ্ন');
  const [newRuleText, setNewRuleText] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [allStudents, setAllStudents] = useState<StudentProfile[]>([]);
  const [allResults, setAllResults] = useState<ExamResultRecord[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchDashboardData = useCallback(async () => {
    setLoadingDashboard(true);
    setDashboardError('');
    try {
      const [studs, res] = await Promise.all([
        loadAllStudentsForTeacher(),
        loadAllExamResultsForTeacher(),
      ]);
      setAllStudents(studs);
      setAllResults(res);
    } catch {
      setDashboardError('শিক্ষার্থী ও ফলাফলের তালিকা লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'students') {
      fetchDashboardData();
    }
    if (tab === 'settings') {
      loadGradingConfigFromFirestore().then(setGradingDraft).catch(() => {});
      loadTeacherRulesFromFirestore().then(setTeacherRules).catch(() => {});
    }
  }, [tab, fetchDashboardData]);

  // Deduplicate students strictly by normalized mobile number (same mobile across multiple registrations = 1 student)
  const uniqueStudents = useMemo(() => {
    const normalizeMobile = (raw: string) => {
      const v = validateBdMobile(raw);
      return v.valid ? v.normalized : toEnglishDigits(raw).trim();
    };

    const grouped = new Map<
      string,
      {
        mobile: string;
        name: string;
        school: string;
        district: string;
        class6Interest: boolean;
        registrationCount: number;
        latestCreatedAtIso: string;
        results: ExamResultRecord[];
        bestPercent: number;
      }
    >();

    for (const s of allStudents) {
      const mobile = normalizeMobile(s.mobile);
      if (!mobile) continue;
      const existing = grouped.get(mobile);
      if (!existing) {
        grouped.set(mobile, {
          mobile,
          name: s.name,
          school: s.school,
          district: s.district,
          class6Interest: s.class6Interest,
          registrationCount: 1,
          latestCreatedAtIso: s.createdAtIso,
          results: [],
          bestPercent: 0,
        });
      } else {
        existing.registrationCount += 1;
        existing.class6Interest = existing.class6Interest || s.class6Interest;
        if ((Date.parse(s.createdAtIso) || 0) >= (Date.parse(existing.latestCreatedAtIso) || 0)) {
          existing.name = s.name || existing.name;
          existing.school = s.school || existing.school;
          existing.district = s.district || existing.district;
          existing.latestCreatedAtIso = s.createdAtIso;
        }
      }
    }

    for (const r of allResults) {
      const mobile = normalizeMobile(r.studentMobile);
      if (!mobile) continue;
      let entry = grouped.get(mobile);
      if (!entry) {
        entry = {
          mobile,
          name: r.studentName,
          school: '',
          district: '',
          class6Interest: false,
          registrationCount: 0,
          latestCreatedAtIso: r.createdAtIso,
          results: [],
          bestPercent: 0,
        };
        grouped.set(mobile, entry);
      }
      entry.results.push(r);
      if (r.percentage > entry.bestPercent) {
        entry.bestPercent = r.percentage;
      }
    }

    return Array.from(grouped.values()).sort(
      (a, b) => (Date.parse(b.latestCreatedAtIso) || 0) - (Date.parse(a.latestCreatedAtIso) || 0)
    );
  }, [allStudents, allResults]);

  const filteredUniqueStudents = useMemo(() => {
    const q = toEnglishDigits(searchQuery).trim().toLowerCase();
    if (!q) return uniqueStudents;
    return uniqueStudents.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        st.mobile.includes(q) ||
        st.school.toLowerCase().includes(q) ||
        st.district.toLowerCase().includes(q)
    );
  }, [uniqueStudents, searchQuery]);

  const integrity = useMemo(() => validateQuestionBankIntegrity(), []);
  const patternOk = useMemo(() => isExamPatternComplete(draft.examPattern), [draft.examPattern]);

  const chapterMatrix = useMemo(() => {
    return CHAPTERS.map((ch) => {
      const qs = ALL_QUESTIONS.filter((q) => q.chapterId === ch.id);
      return {
        chapter: ch,
        mcq: qs.filter((q) => q.type === 'mcq').length,
        fill: qs.filter((q) => q.type === 'fill').length,
        short: qs.filter((q) => q.type === 'short').length,
        creative: qs.filter((q) => q.type === 'creative').length,
        total: qs.length,
      };
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await savePublicConfigToFirestore(draft);
      await saveTeacherEmailsToFirestore(draft.teacherEmails);
      await saveGradingConfigToFirestore(gradingDraft);
      onSaveConfig(draft);
      setStatusMsg('সেটিংস, AI মূল্যায়ন-নীতি এবং অফিসিয়াল পরীক্ষার ধারা সফলভাবে সংরক্ষিত হয়েছে!');
    } catch {
      setErrorMsg('Firestore-এ সেটিংস সংরক্ষণ করা যায়নি। আপনার অনুমোদিত শিক্ষক Google অ্যাকাউন্ট যাচাই করুন।');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = async () => {
    const cleanText = newRuleText.trim();
    if (cleanText.length < 2) return;
    const rule: TeacherRule = {
      id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      questionRef: newRuleRef.trim() || 'সকল প্রশ্ন',
      ruleText: cleanText.slice(0, 400),
      active: true,
      createdBy: teacherEmail,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    try {
      await saveTeacherRuleToFirestore(rule);
      setTeacherRules((prev) => [rule, ...prev]);
      setNewRuleText('');
    } catch {
      setErrorMsg('নির্দেশনা সংরক্ষণ করা যায়নি।');
    }
  };

  const handleToggleRule = async (rule: TeacherRule) => {
    const next = { ...rule, active: !rule.active, updatedAtIso: new Date().toISOString() };
    try {
      await saveTeacherRuleToFirestore(next);
      setTeacherRules((prev) => prev.map((r) => (r.id === rule.id ? next : r)));
    } catch {
      setErrorMsg('নির্দেশনা হালনাগাদ করা যায়নি।');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await deleteTeacherRuleFromFirestore(ruleId);
      setTeacherRules((prev) => prev.filter((r) => r.id !== ruleId));
    } catch {
      setErrorMsg('নির্দেশনা মুছে ফেলা যায়নি।');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
            শিক্ষক মোড · {teacherEmail}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            শিক্ষক সেটিংস ও প্রশ্ন কভারেজ রিপোর্ট
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('students')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 ${
                tab === 'students'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Users className="w-4 h-4" />
              শিক্ষার্থী ড্যাশবোর্ড
            </button>
            <button
              type="button"
              onClick={() => setTab('coverage')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 ${
                tab === 'coverage'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              কভারেজ রিপোর্ট (১৪০)
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 ${
                tab === 'settings'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Settings className="w-4 h-4" />
              CONFIG ও AI নীতি
            </button>
          </div>

          {onOpenInbox && (
            <button
              type="button"
              onClick={onOpenInbox}
              className="tap-target inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-2 text-sm font-bold"
            >
              <Inbox className="w-4 h-4" />
              খাতার ইনবক্স (AI)
            </button>
          )}

          <button
            type="button"
            onClick={onBackHome}
            className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200"
          >
            হোমে যান
          </button>
        </div>
      </div>

      {tab === 'students' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                মোট শিক্ষার্থী (মোবাইল নম্বর ধরে)
              </p>
              <p className="text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {toBengaliDigits(uniqueStudents.length)} জন
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                মোট নিবন্ধন রেকর্ড: {toBengaliDigits(allStudents.length)}টি (একই নম্বরের একাধিক নিবন্ধন ১ জন গণ্য)
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                মোট জমাকৃত পরীক্ষা
              </p>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                {toBengaliDigits(allResults.length)} বার
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                সব ডিভাইস থেকে সংগৃহীত ফলাফল
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                ষষ্ঠ শ্রেণির গ্রুপে আগ্রহী
              </p>
              <p className="text-3xl font-bold text-indigo-700 dark:text-indigo-400 tabular-nums mt-1">
                {toBengaliDigits(uniqueStudents.filter((s) => s.class6Interest).length)} জন
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                অনন্য মোবাইল নম্বর অনুযায়ী
              </p>
            </div>
          </div>

          {dashboardError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm font-bold text-rose-800 dark:text-rose-200">
              {dashboardError}
            </div>
          )}

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                অংশগ্রহণকারী শিক্ষার্থী তালিকা
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="নাম, মোবাইল বা স্কুল খুঁজুন..."
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchDashboardData}
                  disabled={loadingDashboard}
                  className="tap-target inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingDashboard ? 'animate-spin' : ''}`} />
                  রিফ্রেশ
                </button>
              </div>
            </div>

            {loadingDashboard ? (
              <p className="text-sm text-slate-500 py-8 text-center">শিক্ষার্থী তথ্য লোড হচ্ছে...</p>
            ) : filteredUniqueStudents.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                এখনো কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি।
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-3 font-bold">ক্রম</th>
                      <th className="py-3 px-3 font-bold">শিক্ষার্থীর নাম</th>
                      <th className="py-3 px-3 font-bold">মোবাইল নম্বর</th>
                      <th className="py-3 px-3 font-bold">বিদ্যালয় ও জেলা</th>
                      <th className="py-3 px-3 font-bold tabular-nums">পরীক্ষা</th>
                      <th className="py-3 px-3 font-bold tabular-nums">সর্বোচ্চ নম্বর</th>
                      <th className="py-3 px-3 font-bold">ষষ্ঠ শ্রেণি</th>
                      <th className="py-3 pl-3 font-bold">সর্বশেষ নিবন্ধন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredUniqueStudents.map((st, idx) => (
                      <tr key={st.mobile} className="text-slate-800 dark:text-slate-200">
                        <td className="py-3 pr-3 tabular-nums font-semibold">
                          {toBengaliDigits(idx + 1)}
                        </td>
                        <td className="py-3 px-3 font-bold">
                          <div>{st.name}</div>
                          {st.registrationCount > 1 && (
                            <span className="text-xs font-normal text-amber-700 dark:text-amber-400">
                              ({toBengaliDigits(st.registrationCount)}টি ডিভাইস/নিবন্ধন → ১ জন)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 tabular-nums font-semibold">
                          {toBengaliDigits(st.mobile)}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {[st.school, st.district].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="py-3 px-3 tabular-nums font-semibold">
                          {toBengaliDigits(st.results.length)}টি
                        </td>
                        <td className="py-3 px-3 tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {st.results.length > 0 ? `${toBengaliDigits(st.bestPercent)}%` : '—'}
                        </td>
                        <td className="py-3 px-3">
                          {st.class6Interest ? (
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              আগ্রহী ✓
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">না</span>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateBengali(st.latestCreatedAtIso)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'coverage' ? (
        <div className="space-y-6">
          {/* Integrity Banner */}
          <div
            className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-4 ${
              integrity.valid
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
            }`}
          >
            <div className="flex items-start gap-3">
              {integrity.valid ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-lg font-bold">
                  মোট প্রশ্নসংখ্যা: {toBengaliDigits(integrity.total)} / ১৪০ (
                  {integrity.valid ? 'সম্পূর্ণ নির্ভুল ও ডুপ্লিকেটমুক্ত' : 'সতর্কতা পাওয়া গেছে'})
                </h2>
                <p className="text-sm mt-0.5">
                  MCQ: {toBengaliDigits(integrity.mcqCount)}টি · শূন্যস্থান:{' '}
                  {toBengaliDigits(integrity.fillCount)}টি · সংক্ষিপ্ত:{' '}
                  {toBengaliDigits(integrity.shortCount)}টি · সৃজনশীল:{' '}
                  {toBengaliDigits(integrity.creativeCount)}টি
                </p>
              </div>
            </div>
          </div>

          {/* Chapter × Type Matrix */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              অধ্যায়ভিত্তিক ও ধরনভিত্তিক প্রশ্নসংখ্যা
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-4 font-bold">অধ্যায়</th>
                    <th className="py-3 px-3 font-bold tabular-nums">MCQ</th>
                    <th className="py-3 px-3 font-bold tabular-nums">শূন্যস্থান</th>
                    <th className="py-3 px-3 font-bold tabular-nums">সংক্ষিপ্ত</th>
                    <th className="py-3 px-3 font-bold tabular-nums">সৃজনশীল</th>
                    <th className="py-3 pl-3 font-bold tabular-nums text-right">মোট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {chapterMatrix.map((row) => (
                    <tr key={row.chapter.id} className="text-slate-800 dark:text-slate-200">
                      <td className="py-3 pr-4 font-bold">{row.chapter.name}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.mcq)}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.fill)}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.short)}</td>
                      <td className="py-3 px-3 tabular-nums">{toBengaliDigits(row.creative)}</td>
                      <td className="py-3 pl-3 tabular-nums font-bold text-right">
                        {toBengaliDigits(row.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Serial Number Verification Checklist */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              সোর্স PDF ক্রমিক নম্বর কভারেজ চেকলিস্ট (১–১৪০)
            </h2>

            {[
              { title: 'অংশ ১: বহুনির্বাচনি (০১–৫০)', list: MCQ_QUESTIONS, expected: 50 },
              { title: 'অংশ ২: শূন্যস্থান পূরণ (০১–৪০)', list: FILL_QUESTIONS, expected: 40 },
              { title: 'অংশ ৩: সংক্ষিপ্ত প্রশ্ন (০১–৩০)', list: SHORT_QUESTIONS, expected: 30 },
              { title: 'অংশ ৪: সৃজনশীল বড় প্রশ্ন (০১–২০)', list: CREATIVE_QUESTIONS, expected: 20 },
            ].map((sec) => (
              <div key={sec.title} className="space-y-2">
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {sec.title}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: sec.expected }, (_, i) => i + 1).map((num) => {
                    const exists = sec.list.some((q) => q.serial === num);
                    return (
                      <span
                        key={num}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums ${
                          exists
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                        }`}
                      >
                        {toBengaliDigits(String(num).padStart(2, '0'))} {exists ? '✓' : '✗'}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {!patternOk && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-4 text-sm font-bold text-amber-900 dark:text-amber-200">
              সতর্কতা: EXAM_PATTERN-এর সব ঘর পূরণ না থাকলে ধাপ ২-এর মডেল টেস্ট তৈরি করা যাবে না। অনুগ্রহ করে নিচের পরীক্ষার ধারা পূরণ করুন।
            </div>
          )}

          {statusMsg && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-4 text-sm font-bold text-emerald-800 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm font-bold text-rose-800 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* CONFIG Section */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              একাডেমি কনফিগারেশন (CONFIG)
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-1">শিক্ষকের গুগল ইমেইল ১</label>
                <input
                  type="email"
                  required
                  value={draft.teacherEmails[0] || ''}
                  onChange={(e) => {
                    const next = [...draft.teacherEmails];
                    next[0] = e.target.value;
                    setDraft({ ...draft, teacherEmails: next });
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">শিক্ষকের গুগল ইমেইল ২ (ঐচ্ছিক)</label>
                <input
                  type="email"
                  value={draft.teacherEmails[1] || ''}
                  onChange={(e) => {
                    const next = [...draft.teacherEmails];
                    next[1] = e.target.value;
                    setDraft({ ...draft, teacherEmails: next });
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">ষষ্ঠ শ্রেণির WhatsApp গ্রুপ ইনভাইট লিংক</label>
                <input
                  type="url"
                  value={draft.class6WhatsappLink}
                  onChange={(e) => setDraft({ ...draft, class6WhatsappLink: e.target.value })}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">ষষ্ঠ শ্রেণির ফেসবুক গ্রুপ লিংক</label>
                <input
                  type="url"
                  value={draft.class6FacebookGroupLink}
                  onChange={(e) => setDraft({ ...draft, class6FacebookGroupLink: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-bold mb-1">অ্যাপ পাবলিক লিংক (ডিপ্লয়ের পর)</label>
                <input
                  type="url"
                  value={draft.appUrl}
                  onChange={(e) => setDraft({ ...draft, appUrl: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h3 className="text-base font-bold">ফেসবুক পেজ (১–৪)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {draft.facebookPages.map((page, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={page.name}
                      onChange={(e) => {
                        const pages = [...draft.facebookPages];
                        pages[idx] = { ...pages[idx], name: e.target.value };
                        setDraft({ ...draft, facebookPages: pages });
                      }}
                      placeholder={`পেজ ${toBengaliDigits(idx + 1)} নাম`}
                      className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                    <input
                      type="url"
                      value={page.url}
                      onChange={(e) => {
                        const pages = [...draft.facebookPages];
                        pages[idx] = { ...pages[idx], url: e.target.value };
                        setDraft({ ...draft, facebookPages: pages });
                      }}
                      placeholder="https://facebook.com/..."
                      className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h3 className="text-base font-bold">ইউটিউব চ্যানেল</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {draft.youtubeChannels.map((ch, idx) => (
                  <div key={idx} className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ch.name}
                      onChange={(e) => {
                        const list = [...draft.youtubeChannels];
                        list[idx] = { ...list[idx], name: e.target.value };
                        setDraft({ ...draft, youtubeChannels: list });
                      }}
                      placeholder="চ্যানেলের নাম"
                      className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                    <input
                      type="url"
                      value={ch.url}
                      onChange={(e) => {
                        const list = [...draft.youtubeChannels];
                        list[idx] = { ...list[idx], url: e.target.value };
                        setDraft({ ...draft, youtubeChannels: list });
                      }}
                      placeholder="https://youtube.com/..."
                      className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* EXAM_PATTERN Section */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                অফিসিয়াল পরীক্ষার ধারা (EXAM_PATTERN)
              </h2>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    examPattern: DEFAULT_CONFIG.examPattern,
                  }))
                }
                className="tap-target rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100"
              >
                ২০২৬ PDF-এর অফিসিয়াল ধারা বসান
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">বিষয়</label>
                <input
                  type="text"
                  value={draft.examPattern.subject}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      examPattern: { ...draft.examPattern, subject: e.target.value },
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">পূর্ণমান</label>
                <input
                  type="text"
                  value={draft.examPattern.totalMarks}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      examPattern: { ...draft.examPattern, totalMarks: e.target.value },
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">সময় (মিনিট)</label>
                <input
                  type="text"
                  value={draft.examPattern.durationMinutes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      examPattern: { ...draft.examPattern, durationMinutes: e.target.value },
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">MCQ সংখ্যা × নম্বর</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.examPattern.mcqCount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, mcqCount: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={draft.examPattern.mcqMarksEach}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, mcqMarksEach: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">শূন্যস্থান সংখ্যা × নম্বর</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.examPattern.fillCount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, fillCount: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={draft.examPattern.fillMarksEach}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, fillMarksEach: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">সংক্ষিপ্ত সংখ্যা × নম্বর</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.examPattern.shortCount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, shortCount: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={draft.examPattern.shortMarksEach}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, shortMarksEach: e.target.value },
                      })
                    }
                    className="w-1/2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">সৃজনশীল প্রশ্নের সংখ্যা</label>
                <input
                  type="text"
                  value={draft.examPattern.creativeCount}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      examPattern: { ...draft.examPattern, creativeCount: e.target.value },
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">সৃজনশীল উপপ্রশ্ন (ক, খ, গ)</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    value={draft.examPattern.creativeKaMarks}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, creativeKaMarks: e.target.value },
                      })
                    }
                    placeholder="ক"
                    className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-sm text-center"
                  />
                  <input
                    type="text"
                    value={draft.examPattern.creativeKhaMarks}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, creativeKhaMarks: e.target.value },
                      })
                    }
                    placeholder="খ"
                    className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-sm text-center"
                  />
                  <input
                    type="text"
                    value={draft.examPattern.creativeGaMarks}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        examPattern: { ...draft.examPattern, creativeGaMarks: e.target.value },
                      })
                    }
                    placeholder="গ"
                    className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-sm text-center"
                  />
                </div>
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="block text-xs font-bold mb-1">অন্যান্য বিভাগ / নির্দেশনা</label>
                <textarea
                  rows={2}
                  value={draft.examPattern.otherSectionsNote}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      examPattern: { ...draft.examPattern, otherSectionsNote: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm"
                />
              </div>
            </div>
          </div>

          {/* AI Grading Policy Settings */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              AI মূল্যায়ন-নীতি ও অনুমোদন সেটিংস
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">
                  ধাপ না দেখিয়ে শুধু সঠিক উত্তর লিখলে:
                </label>
                <select
                  value={gradingDraft.answerOnlyRule}
                  onChange={(e) =>
                    setGradingDraft({
                      ...gradingDraft,
                      answerOnlyRule: e.target.value === 'full' ? 'full' : 'partial',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                >
                  <option value="partial">আংশিক নম্বর দেবে (ডিফল্ট)</option>
                  <option value="full">পূর্ণ নম্বর দেওয়া যাবে</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  একক (যেমন: মিটার/কেজি/টাকা) বাদ পড়লে:
                </label>
                <select
                  value={gradingDraft.unitDeduction}
                  onChange={(e) =>
                    setGradingDraft({
                      ...gradingDraft,
                      unitDeduction:
                        e.target.value === 'half' || e.target.value === 'one'
                          ? e.target.value
                          : 'none',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                >
                  <option value="none">নম্বর কাটবে না, শুধু মন্তব্য (ডিফল্ট)</option>
                  <option value="half">০.৫ নম্বর কাটবে</option>
                  <option value="one">১ নম্বর কাটবে</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={gradingDraft.carryForwardCredit}
                  onChange={(e) =>
                    setGradingDraft({ ...gradingDraft, carryForwardCredit: e.target.checked })
                  }
                  className="w-4 h-4 mt-1 rounded accent-emerald-700"
                />
                <span>
                  ধারাবাহিক ভুল: আগের অংশের ভুল মান ধরে পরের অংশের পদ্ধতি ঠিক থাকলে পরের অংশে পদ্ধতির নম্বর দাও (চালু)
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={gradingDraft.allowUnapprovedReturn}
                  onChange={(e) =>
                    setGradingDraft({ ...gradingDraft, allowUnapprovedReturn: e.target.checked })
                  }
                  className="w-4 h-4 mt-1 rounded accent-amber-600"
                />
                <span>
                  AI মূল্যায়ন অনুমোদন ছাড়া শিক্ষার্থীকে ফেরত পাঠাও (&quot;প্রাথমিক মূল্যায়ন&quot; হিসেবে — সাধারণত বন্ধ থাকে)
                </span>
              </label>
            </div>
          </div>

          {/* Permanent Teacher Instruction Bank */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <BookmarkPlus className="w-5 h-5 text-emerald-600" />
                শিক্ষকের নির্দেশনা ভান্ডার ({toBengaliDigits(teacherRules.length)}টি)
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newRuleRef}
                onChange={(e) => setNewRuleRef(e.target.value)}
                placeholder="প্রশ্ন (যেমন: C05-খ বা সকল প্রশ্ন)"
                className="sm:col-span-3 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
              <input
                type="text"
                value={newRuleText}
                onChange={(e) => setNewRuleText(e.target.value)}
                placeholder="স্থায়ী মূল্যায়ন নির্দেশনা লিখুন..."
                className="sm:col-span-7 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
              <button
                type="button"
                onClick={handleAddRule}
                className="sm:col-span-2 min-h-[42px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                যোগ করুন
              </button>
            </div>

            {teacherRules.length === 0 ? (
              <p className="text-xs text-slate-500">
                এখনো কোনো স্থায়ী নির্দেশনা যোগ করা হয়নি। খাতা যাচাইয়ের সময় অথবা এখান থেকে নতুন নিয়ম যোগ করুন।
              </p>
            ) : (
              <div className="space-y-2">
                {teacherRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40"
                  >
                    <div className="text-sm">
                      <span className="font-bold text-indigo-700 dark:text-indigo-300 mr-2">
                        [{rule.questionRef}]
                      </span>
                      <span className={rule.active ? '' : 'line-through text-slate-400'}>
                        {rule.ruleText}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleRule(rule)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          rule.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {rule.active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        aria-label="নিয়ম মুছুন"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="tap-target inline-flex items-center gap-2 rounded-xl px-6 py-3 font-bold text-sm shadow-sm disabled:opacity-60"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              <Save className="w-4 h-4" />
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
