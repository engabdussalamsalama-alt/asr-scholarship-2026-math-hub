import {
  DetectedPageMapping,
  EvaluationItem,
  ExamPatternConfig,
  GradingConfig,
  NotebookPageData,
  TeacherRule,
} from '../types';
import { buildGeminiQuestionsPayload } from '../utils/questionRefs';
import { getCurrentTeacherIdToken } from './firebase';

export interface EvaluateNotebookApiResult {
  detectedPageMappings: DetectedPageMapping[];
  items: EvaluationItem[];
  totalProposedMarks: number;
  totalMaxMarks: number;
  strengths: string[];
  improvements: string[];
  outOfBoundsWarnings: string[];
}

export interface ReevaluateNotebookApiResult {
  updatedItems: Array<{
    itemId: string;
    questionRef: string;
    updatedVerdict: 'correct' | 'partial' | 'wrong' | 'unreadable';
    updatedMarks: number | null;
    updatedComment: string;
    changedReason: string;
  }>;
  inconsistencyNotes: string[];
}

export interface GenerateMessagesApiResult {
  teacherSummary: string;
  studentFeedback: string;
  guardianMessage: string;
}

async function postTeacherAiJson<T>(url: string, body: unknown): Promise<T> {
  const idToken = await getCurrentTeacherIdToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(
      data.error || 'AI সার্ভারে সংযোগ করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।'
    );
  }
  return data;
}

export async function runAiEvaluateNotebook(params: {
  pages: NotebookPageData[];
  examPattern: ExamPatternConfig;
  gradingConfig: GradingConfig;
  teacherRules: TeacherRule[];
}): Promise<EvaluateNotebookApiResult> {
  const allRefs = Array.from(
    new Set(params.pages.flatMap((p) => p.questionRefs || []))
  );
  const questions = buildGeminiQuestionsPayload(allRefs, params.examPattern);
  const activeRules = params.teacherRules
    .filter((r) => r.active)
    .map((r) => ({ questionRef: r.questionRef, ruleText: r.ruleText }));

  // Strictly NO student PII (no studentName, studentMobile, or school) sent to Gemini
  const cleanPages = params.pages.map((p) => ({
    pageNumber: p.pageNumber,
    imageDataUrl: p.imageDataUrl,
    questionRefs: p.questionRefs,
  }));

  return postTeacherAiJson<EvaluateNotebookApiResult>('/api/ai/evaluate-notebook', {
    pages: cleanPages,
    questions,
    gradingPolicy: {
      answerOnlyRule: params.gradingConfig.answerOnlyRule,
      unitDeduction: params.gradingConfig.unitDeduction,
      carryForwardCredit: params.gradingConfig.carryForwardCredit,
    },
    instructionRules: activeRules,
  });
}

export async function runAiReevaluateNotebook(params: {
  pages: NotebookPageData[];
  examPattern: ExamPatternConfig;
  gradingConfig: GradingConfig;
  teacherRules: TeacherRule[];
  items: EvaluationItem[];
}): Promise<ReevaluateNotebookApiResult> {
  const allRefs = Array.from(
    new Set([
      ...params.pages.flatMap((p) => p.questionRefs || []),
      ...params.items.map((i) => i.questionRef),
    ])
  );
  const questions = buildGeminiQuestionsPayload(allRefs, params.examPattern);
  const activeRules = params.teacherRules
    .filter((r) => r.active)
    .map((r) => ({ questionRef: r.questionRef, ruleText: r.ruleText }));

  const overriddenItems = params.items
    .filter((it) => it.teacherStatus === 'teacher_overridden')
    .map((it) => ({
      itemId: it.itemId,
      questionRef: it.questionRef,
      pageNumber: it.pageNumber,
      teacherVerdict: it.teacherVerdict || it.aiVerdict,
      teacherMarks:
        it.teacherMarks !== undefined ? it.teacherMarks : it.aiProposedMarks,
      maxMarks: it.maxMarks,
      teacherNote: it.teacherNote || '',
    }));

  const currentItems = params.items.map((it) => ({
    itemId: it.itemId,
    questionRef: it.questionRef,
    pageNumber: it.pageNumber,
    maxMarks: it.maxMarks,
    currentVerdict: it.teacherVerdict || it.aiVerdict,
    currentMarks:
      it.teacherMarks !== undefined ? it.teacherMarks : it.aiProposedMarks,
  }));

  const cleanPages = params.pages.map((p) => ({
    pageNumber: p.pageNumber,
    imageDataUrl: p.imageDataUrl,
    questionRefs: p.questionRefs,
  }));

  return postTeacherAiJson<ReevaluateNotebookApiResult>('/api/ai/reevaluate-notebook', {
    pages: cleanPages,
    questions,
    gradingPolicy: {
      answerOnlyRule: params.gradingConfig.answerOnlyRule,
      unitDeduction: params.gradingConfig.unitDeduction,
      carryForwardCredit: params.gradingConfig.carryForwardCredit,
    },
    instructionRules: activeRules,
    overriddenItems,
    currentItems,
  });
}

export async function runAiGenerateMessages(params: {
  items: EvaluationItem[];
  totalFinalMarks: number;
  totalMaxMarks: number;
  recipientType: 'guardian' | 'self';
  customInstruction?: string;
}): Promise<GenerateMessagesApiResult> {
  const aiCorrectCount = params.items.filter(
    (it) => it.teacherStatus === 'teacher_confirmed'
  ).length;
  const teacherOverriddenCount = params.items.filter(
    (it) =>
      it.teacherStatus === 'teacher_overridden' ||
      it.teacherStatus === 'reevaluated_changed'
  ).length;

  const uncertainOrUnreadableRefs = params.items
    .filter(
      (it) =>
        (it.teacherVerdict || it.aiVerdict) === 'unreadable' ||
        it.confidence < 0.7
    )
    .map((it) => it.questionRef);

  const verifiedItems = params.items.map((it) => ({
    questionRef: it.questionRef,
    chapterName: it.chapterName,
    finalVerdict: it.teacherVerdict || it.aiVerdict,
    finalMarks:
      typeof it.teacherMarks === 'number'
        ? it.teacherMarks
        : typeof it.aiProposedMarks === 'number'
        ? it.aiProposedMarks
        : 0,
    maxMarks: it.maxMarks,
    teacherNote: it.teacherNote || '',
    bengaliComment: it.bengaliComment || '',
  }));

  return postTeacherAiJson<GenerateMessagesApiResult>('/api/ai/generate-messages', {
    verifiedItems,
    totalFinalMarks: params.totalFinalMarks,
    totalMaxMarks: params.totalMaxMarks,
    aiCorrectCount,
    teacherOverriddenCount,
    uncertainOrUnreadableRefs,
    recipientType: params.recipientType,
    customInstruction: params.customInstruction || '',
  });
}
