import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  signInAnonymously,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AppConfig,
  ExamResultRecord,
  GradingConfig,
  NotebookPageData,
  NotebookSubmission,
  RedInkAnnotation,
  StudentProfile,
  TeacherNotebookReview,
  TeacherRule,
} from '../types';
import { sha256Hex } from '../utils/bengali';
import { resolveQuestionIdFromRef } from '../utils/questionRefs';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase offline check: Please check your Firebase configuration.');
    }
    return false;
  }
}

export interface AuthSessionResult {
  user: User | null;
  offlineFallback: boolean;
  errorMessage?: string;
}

export async function ensureStudentAnonymousAuth(): Promise<AuthSessionResult> {
  if (auth.currentUser) {
    return { user: auth.currentUser, offlineFallback: false };
  }
  try {
    const cred = await signInAnonymously(auth);
    return { user: cred.user, offlineFallback: false };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation'
    ) {
      return {
        user: null,
        offlineFallback: true,
        errorMessage:
          'Firebase Console-এ Anonymous Sign-In এখনো চালু করা হয়নি (Authentication > Sign-in method)। আপনার নিবন্ধন ও ফলাফল এই ডিভাইসে নিরাপদে সংরক্ষণ করা হচ্ছে।',
      };
    }
    return {
      user: null,
      offlineFallback: true,
      errorMessage:
        'ইন্টারনেট বা সার্ভার সংযোগে সাময়িক সমস্যা হয়েছে। আপনার তথ্য এই ডিভাইসে সংরক্ষণ করা হচ্ছে এবং অনলাইন হলে সিঙ্ক হবে।',
    };
  }
}

export async function signInTeacherGoogle(): Promise<{
  user: User | null;
  isTeacher: boolean;
  errorMessage?: string;
}> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;
    if (!user.email || !user.emailVerified) {
      await signOut(auth);
      return {
        user: null,
        isTeacher: false,
        errorMessage: 'যাচাইকৃত Google ইমেইল প্রয়োজন। অনুগ্রহ করে আবার চেষ্টা করুন।',
      };
    }

    const authorized = await checkIsTeacherUser(user);
    if (!authorized) {
      await signOut(auth);
      return {
        user: null,
        isTeacher: false,
        errorMessage: `দুঃখিত, "${user.email}" ইমেইলটি শিক্ষক ড্যাশবোর্ডের জন্য অনুমোদিত নয়।`,
      };
    }
    return { user, isTeacher: true };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user') {
      return {
        user: null,
        isTeacher: false,
        errorMessage: 'লগইন উইন্ডোটি বন্ধ করা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
      };
    }
    return {
      user: null,
      isTeacher: false,
      errorMessage: 'Google লগইন সম্পন্ন করা যায়নি। নেটওয়ার্ক ও পপআপ অনুমতি যাচাই করুন।',
    };
  }
}

export async function checkIsTeacherUser(user: User | null): Promise<boolean> {
  if (!user || !user.email || !user.emailVerified) return false;
  if (user.email.toLowerCase() === 'engabdussalam.salama@gmail.com') return true;
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'teacherAccess'));
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data?.teacherEmails)) {
        return data.teacherEmails.some(
          (e: unknown) => typeof e === 'string' && e.toLowerCase() === user.email?.toLowerCase()
        );
      }
    }
  } catch {
    return false;
  }
  return false;
}

export async function signOutAccount(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // ignore signout error
  }
}

export async function computeRecoveryKey(mobile: string, pin: string): Promise<string> {
  return sha256Hex(`asr2026:${mobile.trim()}:${pin.trim()}`);
}

export async function computePinHash(pin: string): Promise<string> {
  return sha256Hex(`asr2026-pin:${pin.trim()}`);
}

export async function saveStudentProfileToFirestore(profile: StudentProfile): Promise<void> {
  const path = `students/${profile.uid}`;
  try {
    const ref = doc(db, 'students', profile.uid);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: profile.uid,
        name: profile.name.slice(0, 80),
        mobile: profile.mobile,
        mobileOwner: profile.mobileOwner === 'self' ? 'self' : 'guardian',
        school: profile.school.slice(0, 120),
        district: profile.district.slice(0, 60),
        guardianConsent: true,
        class6Interest: profile.class6Interest,
        pinHash: profile.pinHash,
        recoveryKey: profile.recoveryKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          name: profile.name.slice(0, 80),
          school: profile.school.slice(0, 120),
          district: profile.district.slice(0, 60),
          class6Interest: profile.class6Interest,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadStudentProfileFromFirestore(uid: string): Promise<StudentProfile | null> {
  const path = `students/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'students', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: String(d.uid || uid),
      name: String(d.name || ''),
      mobile: String(d.mobile || ''),
      mobileOwner: d.mobileOwner === 'self' ? 'self' : 'guardian',
      school: String(d.school || ''),
      district: String(d.district || ''),
      guardianConsent: Boolean(d.guardianConsent),
      class6Interest: Boolean(d.class6Interest),
      pinHash: String(d.pinHash || ''),
      recoveryKey: String(d.recoveryKey || ''),
      createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface RecoverySyncPayload {
  ownerUid: string;
  displayName: string;
  masteredIds: string[];
  bookmarkedIds: string[];
  notesMap: Record<string, string>;
  attemptCount: number;
  bestPercent: number;
}

export async function saveRecoveryAccount(
  recoveryKey: string,
  payload: RecoverySyncPayload
): Promise<void> {
  const path = `recoveryAccounts/${recoveryKey}`;
  try {
    const ref = doc(db, 'recoveryAccounts', recoveryKey);
    const snap = await getDoc(ref);
    const sanitizedNotes: Record<string, string> = {};
    const entries = Object.entries(payload.notesMap).slice(0, 200);
    for (const [k, v] of entries) {
      if (typeof v === 'string' && v.trim()) {
        sanitizedNotes[k.slice(0, 40)] = v.slice(0, 500);
      }
    }
    const baseData = {
      ownerUid: payload.ownerUid,
      displayName: payload.displayName.slice(0, 80),
      masteredIds: payload.masteredIds.slice(0, 200),
      bookmarkedIds: payload.bookmarkedIds.slice(0, 200),
      notesMap: sanitizedNotes,
      attemptCount: Math.max(0, Math.min(10000, Math.round(payload.attemptCount))),
      bestPercent: Math.max(0, Math.min(100, Number(payload.bestPercent))),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...baseData, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, baseData, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchRecoveryAccountByKey(
  recoveryKey: string
): Promise<(RecoverySyncPayload & { recoveryKey: string }) | null> {
  if (!/^[a-f0-9]{64}$/.test(recoveryKey)) return null;
  const path = `recoveryAccounts/${recoveryKey}`;
  try {
    const snap = await getDoc(doc(db, 'recoveryAccounts', recoveryKey));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      recoveryKey,
      ownerUid: String(d.ownerUid || ''),
      displayName: String(d.displayName || ''),
      masteredIds: Array.isArray(d.masteredIds) ? d.masteredIds.map(String) : [],
      bookmarkedIds: Array.isArray(d.bookmarkedIds) ? d.bookmarkedIds.map(String) : [],
      notesMap: (d.notesMap && typeof d.notesMap === 'object' ? d.notesMap : {}) as Record<string, string>,
      attemptCount: Number(d.attemptCount || 0),
      bestPercent: Number(d.bestPercent || 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchRecoveryAccount(
  mobile: string,
  pin: string
): Promise<(RecoverySyncPayload & { recoveryKey: string }) | null> {
  const recoveryKey = await computeRecoveryKey(mobile, pin);
  return fetchRecoveryAccountByKey(recoveryKey);
}

function mapExamResultDoc(id: string, d: Record<string, any>): ExamResultRecord {
  return {
    id,
    uid: String(d.uid),
    studentName: String(d.studentName),
    studentMobile: String(d.studentMobile),
    examMode: d.examMode,
    examTitle: String(d.examTitle),
    chapterId: Number(d.chapterId || 0),
    totalMarks: Number(d.totalMarks || 0),
    obtainedMarks: Number(d.obtainedMarks || 0),
    percentage: Number(d.percentage || 0),
    grade: String(d.grade || ''),
    correctCount: Number(d.correctCount || 0),
    partialCount: Number(d.partialCount || 0),
    wrongCount: Number(d.wrongCount || 0),
    unansweredCount: Number(d.unansweredCount || 0),
    durationSeconds: Number(d.durationSeconds || 0),
    sectionScores: d.sectionScores || {},
    chapterScores: d.chapterScores || {},
    wrongQuestionIds: Array.isArray(d.wrongQuestionIds) ? d.wrongQuestionIds : [],
    recoveryKey: typeof d.recoveryKey === 'string' ? d.recoveryKey : undefined,
    createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
  } as ExamResultRecord;
}

export async function saveExamResultToFirestore(result: ExamResultRecord): Promise<void> {
  const path = `examResults/${result.id}`;
  const validRecoveryKey =
    typeof result.recoveryKey === 'string' && /^[a-f0-9]{64}$/.test(result.recoveryKey)
      ? result.recoveryKey
      : undefined;
  try {
    const payload: Record<string, unknown> = {
      uid: result.uid,
      studentName: result.studentName.slice(0, 80),
      studentMobile: result.studentMobile,
      examMode: result.examMode,
      examTitle: result.examTitle.slice(0, 120),
      chapterId: result.chapterId,
      totalMarks: result.totalMarks,
      obtainedMarks: result.obtainedMarks,
      percentage: result.percentage,
      grade: result.grade.slice(0, 30),
      correctCount: result.correctCount,
      partialCount: result.partialCount,
      wrongCount: result.wrongCount,
      unansweredCount: result.unansweredCount,
      durationSeconds: result.durationSeconds,
      sectionScores: result.sectionScores,
      chapterScores: result.chapterScores,
      wrongQuestionIds: result.wrongQuestionIds.slice(0, 200),
      createdAt: serverTimestamp(),
    };
    if (validRecoveryKey) {
      payload.recoveryKey = validRecoveryKey;
    }
    await setDoc(doc(db, 'examResults', result.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadStudentResultsFromFirestore(
  uid: string,
  recoveryKey?: string
): Promise<ExamResultRecord[]> {
  const path = 'examResults';
  const merged = new Map<string, ExamResultRecord>();
  try {
    const uidSnap = await getDocs(
      query(collection(db, 'examResults'), where('uid', '==', uid), limit(50))
    );
    uidSnap.docs.forEach((docSnap) => {
      merged.set(docSnap.id, mapExamResultDoc(docSnap.id, docSnap.data()));
    });

    if (recoveryKey && /^[a-f0-9]{64}$/.test(recoveryKey)) {
      try {
        const recSnap = await getDocs(
          query(collection(db, 'examResults'), where('recoveryKey', '==', recoveryKey), limit(50))
        );
        recSnap.docs.forEach((docSnap) => {
          merged.set(docSnap.id, mapExamResultDoc(docSnap.id, docSnap.data()));
        });
      } catch {
        // Fallback silently if recoveryKey query cannot run yet
      }
    }

    return Array.from(merged.values())
      .sort((a, b) => (Date.parse(b.createdAtIso) || 0) - (Date.parse(a.createdAtIso) || 0))
      .slice(0, 50);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllStudentsForTeacher(): Promise<StudentProfile[]> {
  const path = 'students';
  try {
    const snap = await getDocs(query(collection(db, 'students'), limit(500)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid || docSnap.id),
        name: String(d.name || ''),
        mobile: String(d.mobile || ''),
        mobileOwner: d.mobileOwner === 'self' ? 'self' : 'guardian',
        school: String(d.school || ''),
        district: String(d.district || ''),
        guardianConsent: Boolean(d.guardianConsent),
        class6Interest: Boolean(d.class6Interest),
        pinHash: String(d.pinHash || ''),
        recoveryKey: String(d.recoveryKey || ''),
        createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllExamResultsForTeacher(): Promise<ExamResultRecord[]> {
  const path = 'examResults';
  try {
    const snap = await getDocs(
      query(collection(db, 'examResults'), orderBy('createdAt', 'desc'), limit(500))
    );
    return snap.docs.map((docSnap) => mapExamResultDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadPublicConfigFromFirestore(): Promise<Partial<AppConfig> | null> {
  const path = 'appSettings/publicConfig';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'publicConfig'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      appUrl: typeof d.appUrl === 'string' ? d.appUrl : undefined,
      facebookPages: Array.isArray(d.facebookPages) ? d.facebookPages : undefined,
      youtubeChannels: Array.isArray(d.youtubeChannels) ? d.youtubeChannels : undefined,
      class6WhatsappLink: typeof d.class6WhatsappLink === 'string' ? d.class6WhatsappLink : undefined,
      class6FacebookGroupLink:
        typeof d.class6FacebookGroupLink === 'string' ? d.class6FacebookGroupLink : undefined,
      examPattern: d.examPattern && typeof d.examPattern === 'object' ? d.examPattern : undefined,
    };
  } catch {
    return null;
  }
}

export async function savePublicConfigToFirestore(config: AppConfig): Promise<void> {
  const path = 'appSettings/publicConfig';
  try {
    await setDoc(doc(db, 'appSettings', 'publicConfig'), {
      appUrl: config.appUrl.slice(0, 300),
      facebookPages: config.facebookPages.slice(0, 4),
      youtubeChannels: config.youtubeChannels.slice(0, 4),
      class6WhatsappLink: config.class6WhatsappLink.slice(0, 300),
      class6FacebookGroupLink: config.class6FacebookGroupLink.slice(0, 300),
      examPattern: config.examPattern,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadTeacherEmailsFromFirestore(): Promise<string[] | null> {
  const path = 'appSettings/teacherAccess';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'teacherAccess'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return Array.isArray(d.teacherEmails) ? d.teacherEmails.map(String) : null;
  } catch {
    return null;
  }
}

export async function saveTeacherEmailsToFirestore(emails: string[]): Promise<void> {
  const path = 'appSettings/teacherAccess';
  const cleaned = emails.map((e) => e.trim()).filter(Boolean).slice(0, 5);
  try {
    await setDoc(doc(db, 'appSettings', 'teacherAccess'), {
      teacherEmails: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export const DEFAULT_GRADING_CONFIG: GradingConfig = {
  answerOnlyRule: 'partial',
  unitDeduction: 'none',
  carryForwardCredit: true,
  allowUnapprovedReturn: false,
};

export async function getCurrentTeacherIdToken(): Promise<string> {
  if (!auth.currentUser || !auth.currentUser.email || !auth.currentUser.emailVerified) {
    throw new Error('শুধুমাত্র লগইনকৃত শিক্ষক এই ফিচারটি ব্যবহার করতে পারবেন।');
  }
  return auth.currentUser.getIdToken(true);
}

export async function loadGradingConfigFromFirestore(): Promise<GradingConfig> {
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'gradingConfig'));
    if (!snap.exists()) return DEFAULT_GRADING_CONFIG;
    const d = snap.data();
    return {
      answerOnlyRule: d.answerOnlyRule === 'full' ? 'full' : 'partial',
      unitDeduction:
        d.unitDeduction === 'half' || d.unitDeduction === 'one' ? d.unitDeduction : 'none',
      carryForwardCredit: d.carryForwardCredit !== false,
      allowUnapprovedReturn: Boolean(d.allowUnapprovedReturn),
    };
  } catch {
    return DEFAULT_GRADING_CONFIG;
  }
}

export async function saveGradingConfigToFirestore(cfg: GradingConfig): Promise<void> {
  const path = 'appSettings/gradingConfig';
  try {
    await setDoc(doc(db, 'appSettings', 'gradingConfig'), {
      answerOnlyRule: cfg.answerOnlyRule,
      unitDeduction: cfg.unitDeduction,
      carryForwardCredit: cfg.carryForwardCredit,
      allowUnapprovedReturn: cfg.allowUnapprovedReturn,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadTeacherRulesFromFirestore(): Promise<TeacherRule[]> {
  const path = 'teacherRules';
  try {
    const snap = await getDocs(query(collection(db, 'teacherRules'), limit(200)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          questionRef: String(d.questionRef || ''),
          ruleText: String(d.ruleText || ''),
          active: d.active !== false,
          createdBy: String(d.createdBy || ''),
          createdAtIso: d.createdAt?.toDate
            ? d.createdAt.toDate().toISOString()
            : new Date().toISOString(),
          updatedAtIso: d.updatedAt?.toDate
            ? d.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
        };
      })
      .sort((a, b) => (Date.parse(b.updatedAtIso) || 0) - (Date.parse(a.updatedAtIso) || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherRuleToFirestore(rule: TeacherRule): Promise<void> {
  const path = `teacherRules/${rule.id}`;
  try {
    const ref = doc(db, 'teacherRules', rule.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: rule.id,
        questionRef: rule.questionRef.slice(0, 40),
        ruleText: rule.ruleText.slice(0, 400),
        active: rule.active,
        createdBy: rule.createdBy.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          id: rule.id,
          questionRef: rule.questionRef.slice(0, 40),
          ruleText: rule.ruleText.slice(0, 400),
          active: rule.active,
          createdBy: rule.createdBy.slice(0, 120),
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTeacherRuleFromFirestore(ruleId: string): Promise<void> {
  const path = `teacherRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'teacherRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapNotebookDoc(id: string, d: Record<string, any>): NotebookSubmission {
  return {
    id,
    studentUid: String(d.studentUid || ''),
    studentMobile: String(d.studentMobile || ''),
    recoveryKey: String(d.recoveryKey || ''),
    studentName: String(d.studentName || ''),
    recipientType: d.recipientType === 'self' ? 'self' : 'guardian',
    examTitle: String(d.examTitle || ''),
    status:
      d.status === 'teacher_approved' || d.status === 'ai_evaluated' ? d.status : 'new',
    pageCount: Number(d.pageCount || 0),
    pageSummaries: Array.isArray(d.pageSummaries) ? d.pageSummaries : [],
    totalMaxMarks: Number(d.totalMaxMarks || 0),
    isTeacherApproved: Boolean(d.isTeacherApproved),
    isProvisionalAiReturned: Boolean(d.isProvisionalAiReturned),
    approvedMarks: Number(d.approvedMarks || 0),
    approvedFeedbackForStudent: String(d.approvedFeedbackForStudent || ''),
    approvedAnnotations: Array.isArray(d.approvedAnnotations) ? d.approvedAnnotations : [],
    approvedItemSummaries: Array.isArray(d.approvedItemSummaries) ? d.approvedItemSummaries : [],
    approvedWrongQuestionIds: Array.isArray(d.approvedWrongQuestionIds)
      ? d.approvedWrongQuestionIds
      : [],
    createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
    updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : new Date().toISOString(),
  };
}

export async function submitNotebookToFirestore(input: {
  id: string;
  studentUid: string;
  studentMobile: string;
  recoveryKey: string;
  studentName: string;
  recipientType: 'guardian' | 'self';
  examTitle: string;
  totalMaxMarks: number;
  pages: Array<{
    pageId: string;
    pageNumber: number;
    questionRefs: string[];
    imageDataUrl: string;
    width: number;
    height: number;
  }>;
}): Promise<NotebookSubmission> {
  const path = `notebooks/${input.id}`;
  try {
    const pageSummaries = input.pages.map((p) => ({
      pageNumber: p.pageNumber,
      questionRefs: p.questionRefs.slice(0, 40),
    }));

    const payload = {
      id: input.id,
      studentUid: input.studentUid,
      studentMobile: input.studentMobile,
      recoveryKey: input.recoveryKey,
      studentName: input.studentName.slice(0, 80),
      recipientType: input.recipientType,
      examTitle: input.examTitle.slice(0, 120),
      status: 'new',
      pageCount: input.pages.length,
      pageSummaries,
      totalMaxMarks: Math.max(0, Number(input.totalMaxMarks) || 0),
      isTeacherApproved: false,
      isProvisionalAiReturned: false,
      approvedMarks: 0,
      approvedFeedbackForStudent: '',
      approvedAnnotations: [],
      approvedItemSummaries: [],
      approvedWrongQuestionIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'notebooks', input.id), payload);

    await Promise.all(
      input.pages.map((p) =>
        setDoc(doc(db, 'notebooks', input.id, 'pages', p.pageId), {
          pageId: p.pageId,
          pageNumber: p.pageNumber,
          questionRefs: p.questionRefs.slice(0, 40),
          imageDataUrl: p.imageDataUrl,
          width: Math.max(1, Math.round(p.width)),
          height: Math.max(1, Math.round(p.height)),
          createdAt: serverTimestamp(),
        })
      )
    );

    const nowIso = new Date().toISOString();
    return {
      ...payload,
      status: 'new',
      approvedAnnotations: [],
      approvedItemSummaries: [],
      approvedWrongQuestionIds: [],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadStudentNotebooksFromFirestore(
  uid: string,
  recoveryKey?: string
): Promise<NotebookSubmission[]> {
  const path = 'notebooks';
  const merged = new Map<string, NotebookSubmission>();
  try {
    const uidSnap = await getDocs(
      query(collection(db, 'notebooks'), where('studentUid', '==', uid), limit(50))
    );
    uidSnap.docs.forEach((docSnap) => {
      merged.set(docSnap.id, mapNotebookDoc(docSnap.id, docSnap.data()));
    });

    if (recoveryKey && /^[a-f0-9]{64}$/.test(recoveryKey)) {
      try {
        const recSnap = await getDocs(
          query(collection(db, 'notebooks'), where('recoveryKey', '==', recoveryKey), limit(50))
        );
        recSnap.docs.forEach((docSnap) => {
          merged.set(docSnap.id, mapNotebookDoc(docSnap.id, docSnap.data()));
        });
      } catch {
        // Fallback silently if recoveryKey query cannot run
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => (Date.parse(b.createdAtIso) || 0) - (Date.parse(a.createdAtIso) || 0)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadNotebookPagesFromFirestore(
  notebookId: string
): Promise<NotebookPageData[]> {
  const path = `notebooks/${notebookId}/pages`;
  try {
    const snap = await getDocs(collection(db, 'notebooks', notebookId, 'pages'));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          pageId: String(d.pageId || docSnap.id),
          pageNumber: Number(d.pageNumber || 1),
          questionRefs: Array.isArray(d.questionRefs) ? d.questionRefs.map(String) : [],
          imageDataUrl: String(d.imageDataUrl || ''),
          width: Number(d.width || 800),
          height: Number(d.height || 1000),
          createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : undefined,
        };
      })
      .sort((a, b) => a.pageNumber - b.pageNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllNotebooksForTeacher(): Promise<NotebookSubmission[]> {
  const path = 'notebooks';
  try {
    const snap = await getDocs(
      query(collection(db, 'notebooks'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((docSnap) => mapNotebookDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadTeacherNotebookReview(
  notebookId: string
): Promise<TeacherNotebookReview | null> {
  const path = `notebooks/${notebookId}/teacherPrivate/review`;
  try {
    const snap = await getDoc(doc(db, 'notebooks', notebookId, 'teacherPrivate', 'review'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      notebookId: String(d.notebookId || notebookId),
      items: Array.isArray(d.items) ? d.items : [],
      aiTotalMarks: Number(d.aiTotalMarks || 0),
      finalTotalMarks: Number(d.finalTotalMarks || 0),
      totalMaxMarks: Number(d.totalMaxMarks || 0),
      strengths: Array.isArray(d.strengths) ? d.strengths.map(String) : [],
      improvements: Array.isArray(d.improvements) ? d.improvements.map(String) : [],
      outOfBoundsWarnings: Array.isArray(d.outOfBoundsWarnings)
        ? d.outOfBoundsWarnings.map(String)
        : [],
      detectedPageMappings: Array.isArray(d.detectedPageMappings) ? d.detectedPageMappings : [],
      decisionLog: Array.isArray(d.decisionLog) ? d.decisionLog : [],
      teacherSummaryMsg: String(d.teacherSummaryMsg || ''),
      studentFeedbackMsg: String(d.studentFeedbackMsg || ''),
      guardianMessageMsg: String(d.guardianMessageMsg || ''),
      whatsappSent: Boolean(d.whatsappSent),
      whatsappSentAtIso: typeof d.whatsappSentAtIso === 'string' ? d.whatsappSentAtIso : undefined,
      teacherPreMarks:
        d.teacherPreMarks && typeof d.teacherPreMarks === 'object' ? d.teacherPreMarks : undefined,
      approvedBy: String(d.approvedBy || ''),
      updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveTeacherNotebookReview(review: TeacherNotebookReview): Promise<void> {
  const path = `notebooks/${review.notebookId}/teacherPrivate/review`;
  try {
    const payload: Record<string, unknown> = {
      notebookId: review.notebookId,
      items: review.items.slice(0, 80),
      aiTotalMarks: Math.max(0, Number(review.aiTotalMarks) || 0),
      finalTotalMarks: Math.max(0, Number(review.finalTotalMarks) || 0),
      totalMaxMarks: Math.max(0, Number(review.totalMaxMarks) || 0),
      strengths: review.strengths.slice(0, 5),
      improvements: review.improvements.slice(0, 5),
      outOfBoundsWarnings: review.outOfBoundsWarnings.slice(0, 50),
      detectedPageMappings: review.detectedPageMappings.slice(0, 20),
      decisionLog: review.decisionLog.slice(0, 200),
      teacherSummaryMsg: review.teacherSummaryMsg.slice(0, 4000),
      studentFeedbackMsg: review.studentFeedbackMsg.slice(0, 4000),
      guardianMessageMsg: review.guardianMessageMsg.slice(0, 4000),
      whatsappSent: Boolean(review.whatsappSent),
      approvedBy: review.approvedBy.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (review.whatsappSentAtIso) {
      payload.whatsappSentAtIso = review.whatsappSentAtIso.slice(0, 50);
    }
    if (review.teacherPreMarks) {
      payload.teacherPreMarks = review.teacherPreMarks;
    }
    await setDoc(doc(db, 'notebooks', review.notebookId, 'teacherPrivate', 'review'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markNotebookAiEvaluated(
  notebook: NotebookSubmission,
  review: TeacherNotebookReview,
  allowUnapprovedReturn: boolean
): Promise<NotebookSubmission> {
  await saveTeacherNotebookReview(review);

  const nextStatus = notebook.isTeacherApproved ? 'teacher_approved' : 'ai_evaluated';
  if (allowUnapprovedReturn && !notebook.isTeacherApproved) {
    return publishNotebookToStudent(notebook, review, true);
  }

  const ref = doc(db, 'notebooks', notebook.id);
  const existing = await getDoc(ref);
  if (!existing.exists()) throw new Error('খাতাটি খুঁজে পাওয়া যায়নি।');
  const d = existing.data();
  const payload = {
    id: notebook.id,
    studentUid: String(d.studentUid),
    studentMobile: String(d.studentMobile),
    recoveryKey: String(d.recoveryKey),
    studentName: String(d.studentName),
    recipientType: d.recipientType === 'self' ? 'self' : 'guardian',
    examTitle: String(d.examTitle),
    status: nextStatus,
    pageCount: Number(d.pageCount),
    pageSummaries: Array.isArray(d.pageSummaries) ? d.pageSummaries : [],
    totalMaxMarks: Math.max(0, Number(review.totalMaxMarks) || Number(d.totalMaxMarks) || 0),
    isTeacherApproved: Boolean(d.isTeacherApproved),
    isProvisionalAiReturned: Boolean(d.isProvisionalAiReturned),
    approvedMarks: Number(d.approvedMarks || 0),
    approvedFeedbackForStudent: String(d.approvedFeedbackForStudent || ''),
    approvedAnnotations: Array.isArray(d.approvedAnnotations) ? d.approvedAnnotations : [],
    approvedItemSummaries: Array.isArray(d.approvedItemSummaries) ? d.approvedItemSummaries : [],
    approvedWrongQuestionIds: Array.isArray(d.approvedWrongQuestionIds)
      ? d.approvedWrongQuestionIds
      : [],
    createdAt: d.createdAt,
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, payload);
  return {
    ...notebook,
    status: nextStatus,
    totalMaxMarks: payload.totalMaxMarks,
    updatedAtIso: new Date().toISOString(),
  };
}

export async function publishNotebookToStudent(
  notebook: NotebookSubmission,
  review: TeacherNotebookReview,
  provisional = false
): Promise<NotebookSubmission> {
  const path = `notebooks/${notebook.id}`;
  try {
    await saveTeacherNotebookReview(review);

    const ref = doc(db, 'notebooks', notebook.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) throw new Error('খাতাটি খুঁজে পাওয়া যায়নি।');
    const d = existing.data();

    const approvedAnnotations: RedInkAnnotation[] = [];
    const approvedItemSummaries = review.items.slice(0, 80).map((it) => {
      const verdict = it.teacherVerdict || it.aiVerdict;
      const marks =
        typeof it.teacherMarks === 'number'
          ? it.teacherMarks
          : typeof it.aiProposedMarks === 'number'
          ? it.aiProposedMarks
          : 0;
      for (const ann of it.annotations || []) {
        if (approvedAnnotations.length < 150) {
          approvedAnnotations.push(ann);
        }
      }
      return {
        questionRef: it.questionRef,
        questionId: resolveQuestionIdFromRef(it.questionRef, it.questionId),
        chapterName: it.chapterName,
        verdict,
        marks,
        maxMarks: it.maxMarks,
        comment: it.teacherNote || it.bengaliComment || '',
      };
    });

    const wrongIdSet = new Set<string>();
    approvedItemSummaries.forEach((s) => {
      if (s.verdict === 'wrong' || s.verdict === 'partial' || s.verdict === 'unreadable') {
        const resolved = resolveQuestionIdFromRef(s.questionRef, s.questionId);
        if (resolved && !resolved.includes(' ')) {
          wrongIdSet.add(resolved);
        }
      }
    });

    const nextStatus = provisional ? 'ai_evaluated' : 'teacher_approved';
    const feedbackForStudent = provisional
      ? review.studentFeedbackMsg ||
        'প্রাথমিক মূল্যায়ন: এটি AI-এর প্রাথমিক যাচাই, শিক্ষক চূড়ান্ত অনুমোদন দিলে পূর্ণ মন্তব্য দেখতে পাবে।'
      : review.studentFeedbackMsg || '';

    const payload = {
      id: notebook.id,
      studentUid: String(d.studentUid),
      studentMobile: String(d.studentMobile),
      recoveryKey: String(d.recoveryKey),
      studentName: String(d.studentName),
      recipientType: d.recipientType === 'self' ? 'self' : 'guardian',
      examTitle: String(d.examTitle),
      status: nextStatus,
      pageCount: Number(d.pageCount),
      pageSummaries: Array.isArray(d.pageSummaries) ? d.pageSummaries : [],
      totalMaxMarks: Math.max(0, Number(review.totalMaxMarks) || Number(d.totalMaxMarks) || 0),
      isTeacherApproved: !provisional,
      isProvisionalAiReturned: provisional,
      approvedMarks: Math.max(0, Number(review.finalTotalMarks) || 0),
      approvedFeedbackForStudent: feedbackForStudent.slice(0, 4000),
      approvedAnnotations,
      approvedItemSummaries,
      approvedWrongQuestionIds: Array.from(wrongIdSet).slice(0, 100),
      createdAt: d.createdAt,
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return {
      ...notebook,
      status: nextStatus,
      totalMaxMarks: payload.totalMaxMarks,
      isTeacherApproved: payload.isTeacherApproved,
      isProvisionalAiReturned: payload.isProvisionalAiReturned,
      approvedMarks: payload.approvedMarks,
      approvedFeedbackForStudent: payload.approvedFeedbackForStudent,
      approvedAnnotations: payload.approvedAnnotations,
      approvedItemSummaries: payload.approvedItemSummaries,
      approvedWrongQuestionIds: payload.approvedWrongQuestionIds,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
