import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ASR_LOGO_PATH } from '../config/appConfig';
import {
  computePinHash,
  computeRecoveryKey,
  ensureStudentAnonymousAuth,
  fetchRecoveryAccount,
  loadStudentResultsFromFirestore,
  saveRecoveryAccount,
  saveStudentProfileToFirestore,
  signInTeacherGoogle,
} from '../services/firebase';
import { ExamResultRecord, StudentProfile } from '../types';
import { toEnglishDigits, validateBdMobile } from '../utils/bengali';

interface StudentAuthScreenProps {
  onStudentAuthenticated: (
    profile: StudentProfile,
    recoveredData?: {
      masteredIds: string[];
      bookmarkedIds: string[];
      notesMap: Record<string, string>;
      results?: ExamResultRecord[];
    }
  ) => void;
  onTeacherAuthenticated: (email: string) => void;
  onOpenPrivacy: () => void;
}

export const StudentAuthScreen: React.FC<StudentAuthScreenProps> = ({
  onStudentAuthenticated,
  onTeacherAuthenticated,
  onOpenPrivacy,
}) => {
  const [tab, setTab] = useState<'register' | 'recover'>('register');

  // Registration fields
  const [name, setName] = useState('');
  const [mobile1, setMobile1] = useState('');
  const [mobile2, setMobile2] = useState('');
  const [mobileOwner, setMobileOwner] = useState<'guardian' | 'self'>('guardian');
  const [pin, setPin] = useState('');
  const [school, setSchool] = useState('');
  const [district, setDistrict] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [class6Interest, setClass6Interest] = useState(false);

  // Recovery fields
  const [recMobile, setRecMobile] = useState('');
  const [recPin, setRecPin] = useState('');
  const [recName, setRecName] = useState('');

  const [loading, setLoading] = useState(false);
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setErrorMsg('অনুগ্রহ করে শিক্ষার্থীর পুরো নাম লিখুন (কমপক্ষে ২ অক্ষর)।');
      return;
    }

    const m1 = validateBdMobile(mobile1);
    const m2 = validateBdMobile(mobile2);
    if (!m1.valid) {
      setErrorMsg('সঠিক ১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (০১৩ থেকে ০১৯ দিয়ে শুরু)।');
      return;
    }
    if (m1.normalized !== m2.normalized) {
      setErrorMsg('দুইবার লেখা মোবাইল নম্বর মেলেনি! অনুগ্রহ করে ভালোভাবে যাচাই করে লিখুন।');
      return;
    }

    const cleanPin = toEnglishDigits(pin).trim();
    if (!/^[0-9]{4,6}$/.test(cleanPin)) {
      setErrorMsg('অন্য ডিভাইসে ফিরে আসার জন্য ৪ থেকে ৬ সংখ্যার একটি পিন দিন (যেমন: ১২৩৪ বা ১২৩৪৫৬)।');
      return;
    }

    if (!guardianConsent) {
      setErrorMsg('নিবন্ধন সম্পূর্ণ করতে অভিভাবকের সম্মতির ঘরটিতে টিক চিহ্ন দেওয়া বাধ্যতামূলক।');
      return;
    }

    setLoading(true);
    try {
      const authRes = await ensureStudentAnonymousAuth();
      const uid = authRes.user?.uid || `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const pinHash = await computePinHash(cleanPin);
      const recoveryKey = await computeRecoveryKey(m1.normalized, cleanPin);

      const profile: StudentProfile = {
        uid,
        name: cleanName,
        mobile: m1.normalized,
        mobileOwner,
        school: school.trim(),
        district: district.trim(),
        guardianConsent: true,
        class6Interest,
        pinHash,
        recoveryKey,
        createdAtIso: new Date().toISOString(),
      };

      if (authRes.user) {
        try {
          await saveStudentProfileToFirestore(profile);
          await saveRecoveryAccount(recoveryKey, {
            ownerUid: uid,
            displayName: cleanName,
            masteredIds: [],
            bookmarkedIds: [],
            notesMap: {},
            attemptCount: 0,
            bestPercent: 0,
          });
        } catch {
          setInfoMsg('অনলাইন ডেটাবেসে সিঙ্ক করতে সাময়িক দেরি হচ্ছে; স্থানীয়ভাবে সংরক্ষণ করা হয়েছে।');
        }
      } else if (authRes.errorMessage) {
        setInfoMsg(authRes.errorMessage);
      }

      onStudentAuthenticated(profile);
    } catch {
      setErrorMsg('নিবন্ধন সম্পন্ন করতে সমস্যা হয়েছে। নেটওয়ার্ক সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const m = validateBdMobile(recMobile);
    if (!m.valid) {
      setErrorMsg('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (০১৩–০১৯)।');
      return;
    }
    const cleanPin = toEnglishDigits(recPin).trim();
    if (!/^[0-9]{4,6}$/.test(cleanPin)) {
      setErrorMsg('৪ থেকে ৬ সংখ্যার সঠিক পিন দিন।');
      return;
    }

    setLoading(true);
    try {
      const authRes = await ensureStudentAnonymousAuth();
      if (!authRes.user) {
        setErrorMsg(
          authRes.errorMessage ||
            'অন্য ডিভাইস থেকে তথ্য আনতে ইন্টারনেট ও Firebase সংযোগ প্রয়োজন।'
        );
        setLoading(false);
        return;
      }

      const recovered = await fetchRecoveryAccount(m.normalized, cleanPin);
      if (!recovered) {
        setErrorMsg('এই মোবাইল নম্বর ও পিন দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে নম্বর ও পিন যাচাই করুন অথবা নতুন নিবন্ধন করুন।');
        setLoading(false);
        return;
      }

      const uid = authRes.user.uid;
      const pinHash = await computePinHash(cleanPin);
      const displayName = recName.trim() || recovered.displayName;
      const profile: StudentProfile = {
        uid,
        name: displayName,
        mobile: m.normalized,
        school: '',
        district: '',
        guardianConsent: true,
        class6Interest: false,
        pinHash,
        recoveryKey: recovered.recoveryKey,
        createdAtIso: new Date().toISOString(),
      };

      await saveStudentProfileToFirestore(profile);
      await saveRecoveryAccount(recovered.recoveryKey, {
        ownerUid: uid,
        displayName,
        masteredIds: recovered.masteredIds,
        bookmarkedIds: recovered.bookmarkedIds,
        notesMap: recovered.notesMap,
        attemptCount: recovered.attemptCount,
        bestPercent: recovered.bestPercent,
      });

      let recoveredResults: ExamResultRecord[] = [];
      try {
        recoveredResults = await loadStudentResultsFromFirestore(uid, recovered.recoveryKey);
      } catch {
        recoveredResults = [];
      }

      onStudentAuthenticated(profile, {
        masteredIds: recovered.masteredIds,
        bookmarkedIds: recovered.bookmarkedIds,
        notesMap: recovered.notesMap,
        results: recoveredResults,
      });
    } catch {
      setErrorMsg('অ্যাকাউন্ট পুনরুদ্ধারে সমস্যা হয়েছে। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

  const handleTeacherLogin = async () => {
    setErrorMsg('');
    setTeacherLoading(true);
    const res = await signInTeacherGoogle();
    setTeacherLoading(false);
    if (res.isTeacher && res.user?.email) {
      onTeacherAuthenticated(res.user.email);
    } else if (res.errorMessage) {
      setErrorMsg(res.errorMessage);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col justify-center py-8 px-4 bg-gradient-to-br from-slate-50 via-emerald-50/40 to-sky-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Splash / Academy Welcome Panel */}
        <div className="lg:col-span-5 rounded-3xl p-6 sm:p-8 text-white flex flex-col justify-between shadow-lg relative overflow-hidden"
          style={{ background: 'linear-gradient(145deg, var(--accent) 0%, var(--accent-strong) 100%)' }}
        >
          <div className="space-y-5 relative z-10">
            <div className="flex items-center gap-3.5">
              <img
                src={ASR_LOGO_PATH}
                alt="এ এস আর একাডেমি লোগো"
                className="w-16 h-16 rounded-2xl bg-white p-1.5 object-contain shadow-md shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <p className="text-sm font-semibold text-white/90">এ এস আর একাডেমি (ASR Academy)</p>
                <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-balance">
                  ASR বৃত্তি পরীক্ষা ২০২৬ – গণিত লার্নিং হাব
                </h1>
              </div>
            </div>

            <p className="text-base text-white/95 leading-relaxed">
              পঞ্চম শ্রেণির প্রাথমিক বৃত্তি পরীক্ষা ২০২৬-এর জন্য সম্পূর্ণ পাঠ্যবইভিত্তিক ১৪০টি নির্বাচিত প্রশ্নের অনুশীলন, পূর্ণাঙ্গ পরীক্ষা, ভুল সংশোধন ও বুদ্ধিদীপ্ত পরামর্শ।
            </p>

            <div className="space-y-3 pt-2 text-sm text-white/95">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>৫০টি MCQ, ৪০টি শূন্যস্থান, ৩০টি সংক্ষিপ্ত ও ২০টি সৃজনশীল (ক, খ, গ) প্রশ্ন</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>১০টি অধ্যায়ের রঙিন কার্ড, টাইমার ও অফলাইন-সুরক্ষিত পরীক্ষা ব্যবস্থা</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>তাৎক্ষণিক রেজাল্ট, দুর্বল অধ্যায় নির্ণয় ও ভুল রিভিশন নোটবুক</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-white/20 flex flex-wrap items-center justify-between gap-3 text-xs text-white/90 relative z-10">
            <span>এ এস আর একাডেমি · প্রাথমিক বৃত্তি ২০২৬</span>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="underline font-semibold hover:text-white tap-target px-1"
            >
              গোপনীয়তা ও অভিভাবক নীতি
            </button>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm flex flex-col justify-between">
          <div className="space-y-5">
            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setErrorMsg('');
                }}
                className={`tap-target rounded-lg px-3 py-2 text-sm font-bold transition-colors whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                নতুন শিক্ষার্থী নিবন্ধন
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('recover');
                  setErrorMsg('');
                }}
                className={`tap-target rounded-lg px-3 py-2 text-sm font-bold transition-colors whitespace-nowrap ${
                  tab === 'recover'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                মোবাইল ও পিন দিয়ে প্রবেশ
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-sm font-medium text-rose-800 dark:text-rose-200"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3.5 text-sm font-medium text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {tab === 'register' ? (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                    শিক্ষার্থীর নাম (বাংলা বা ইংরেজিতে) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="যেমন: তানভীর আহমেদ"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      মোবাইল নম্বর (১১ ডিজিট) <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={mobile1}
                        onChange={(e) => setMobile1(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      মোবাইল নম্বর পুনরায় লিখুন <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={mobile2}
                        onChange={(e) => setMobile2(e.target.value)}
                        placeholder="ভুল এড়াতে আবার লিখুন"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Mobile Owner Selection */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    এই মোবাইল নম্বরটি কার? <span className="text-rose-600">*</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="mobileOwner"
                        checked={mobileOwner === 'guardian'}
                        onChange={() => setMobileOwner('guardian')}
                        className="w-4 h-4 accent-emerald-700"
                      />
                      <span>অভিভাবক</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="mobileOwner"
                        checked={mobileOwner === 'self'}
                        onChange={() => setMobileOwner('self')}
                        className="w-4 h-4 accent-emerald-700"
                      />
                      <span>আমার নিজের</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      ৪–৬ সংখ্যার পিন <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        inputMode="numeric"
                        minLength={4}
                        maxLength={6}
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="৪ থেকে ৬ সংখ্যা"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      বিদ্যালয়ের নাম (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      value={school}
                      onChange={(e) => setSchool(e.target.value)}
                      placeholder="সরকারি প্রাথমিক বিদ্যালয়"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      জেলা (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="যেমন: ঢাকা"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Mandatory Guardian Consent */}
                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardianConsent}
                    onChange={(e) => setGuardianConsent(e.target.checked)}
                    className="w-5 h-5 mt-0.5 rounded accent-emerald-700 shrink-0"
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    আমার অভিভাবকের অনুমতিতে নাম ও মোবাইল নম্বর এ এস আর একাডেমিকে দিচ্ছি। এটি শুধু পরীক্ষার ফলাফল ও একাডেমির যোগাযোগের জন্য ব্যবহার হবে। জমা দেওয়া খাতা প্রাথমিক মূল্যায়নের জন্য AI দিয়ে দেখা হতে পারে এবং শিক্ষক চূড়ান্ত নম্বর দেবেন।{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onOpenPrivacy();
                      }}
                      className="underline font-bold text-emerald-700 dark:text-emerald-400"
                    >
                      গোপনীয়তা-নোটিশ
                    </button>
                  </span>
                </label>

                {/* Optional Class 6 Group Interest */}
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <input
                    type="checkbox"
                    checked={class6Interest}
                    onChange={(e) => setClass6Interest(e.target.checked)}
                    className="w-5 h-5 rounded accent-emerald-700 shrink-0"
                  />
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    ষষ্ঠ শ্রেণির জন্য ASR-এর গ্রুপে যুক্ত হতে চাই। (ঐচ্ছিক)
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="tap-target w-full rounded-xl font-bold text-base py-3.5 px-6 shadow-sm transition-opacity disabled:opacity-60 flex items-center justify-center gap-2"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <UserCheck className="w-5 h-5" />
                  {loading ? 'প্রবেশ করা হচ্ছে...' : 'শুরু করি ও পরীক্ষা দেই'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRecover} className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    আগে অন্য মোবাইল বা কম্পিউটারে নিবন্ধন করে থাকলে সেই মোবাইল নম্বর ও আপনার ৪ থেকে ৬ সংখ্যার পিন দিয়ে আপনার আগের ফলাফল, আয়ত্ত তালিকা ও নোট ফিরে পান।
                  </span>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                    নিবন্ধিত মোবাইল নম্বর (১১ ডিজিট)
                  </label>
                  <input
                    type="tel"
                    required
                    value={recMobile}
                    onChange={(e) => setRecMobile(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                    ৪ থেকে ৬ সংখ্যার পিন
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    minLength={4}
                    maxLength={6}
                    required
                    value={recPin}
                    onChange={(e) => setRecPin(e.target.value)}
                    placeholder="••••••"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                    নাম (প্রয়োজনে পরিবর্তন করুন - ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="আগের নাম রাখতে খালি রাখুন"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="tap-target w-full rounded-xl font-bold text-base py-3.5 px-6 shadow-sm transition-opacity disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  {loading ? 'তথ্য খোঁজা হচ্ছে...' : 'আমার অ্যাকাউন্টে প্রবেশ করি'}
                </button>
              </form>
            )}
          </div>

          {/* Teacher Google Login */}
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              শুধুমাত্র অনুমোদিত শিক্ষকের জন্য
            </span>
            <button
              type="button"
              onClick={handleTeacherLogin}
              disabled={teacherLoading}
              className="tap-target inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <Lock className="w-4 h-4" />
              {teacherLoading ? 'যাচাই হচ্ছে...' : 'শিক্ষক লগইন (Google)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
