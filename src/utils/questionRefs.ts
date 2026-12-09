import { CHAPTER_MAP } from '../data/chapters';
import {
  CREATIVE_QUESTIONS,
  FILL_QUESTIONS,
  MCQ_QUESTIONS,
  QUESTION_MAP,
  SHORT_QUESTIONS,
} from '../data/questions';
import { ExamPatternConfig, QuestionTypeCategory } from '../types';
import { toBengaliDigits, toEnglishDigits } from './bengali';
import { getCreativeMarksFromPattern } from './evaluation';

export interface QuestionRefEntry {
  questionRef: string;
  groupCode: string;
  questionId: string;
  subLabel: '' | 'ক' | 'খ' | 'গ';
  displayLabel: string;
  chapterId: number;
  chapterName: string;
  questionTypeCategory: QuestionTypeCategory;
  promptText: string;
  modelAnswer: string;
  solutionSteps: string[];
  maxMarks: number;
}

function detectQuestionCategory(chapterId: number, text: string): QuestionTypeCategory {
  if (
    chapterId === 9 ||
    /ত্রিভুজ|আয়ত|বর্গ|বৃত্ত|কোণ|জ্যামিতি|রম্বস|সামান্তরিক|ট্রাপিজিয়াম|চতুর্ভুজ|ব্যাস|ব্যাসার্ধ|চিত্র/.test(
      text
    )
  ) {
    return 'geometry';
  }
  if (/কাকে বলে|কী|কয়টি|বৈশিষ্ট্য|সম্পর্ক|সূত্র লেখ|সংজ্ঞা|সত্য|মিথ্যা/.test(text)) {
    return 'verbal';
  }
  return 'numeric';
}

export function getAllQuestionRefEntries(pattern: ExamPatternConfig): QuestionRefEntry[] {
  const creativeMarks = getCreativeMarksFromPattern(pattern);
  const shortMark = Number(toEnglishDigits(pattern.shortMarksEach)) || 1;
  const fillMark = Number(toEnglishDigits(pattern.fillMarksEach)) || 1;
  const mcqMark = Number(toEnglishDigits(pattern.mcqMarksEach)) || 1;

  const entries: QuestionRefEntry[] = [];

  for (const c of CREATIVE_QUESTIONS) {
    const code = `C${String(c.serial).padStart(2, '0')}`;
    const chName = CHAPTER_MAP[c.chapterId]?.name || `অধ্যায় ${toBengaliDigits(c.chapterId)}`;
    const subM = [creativeMarks.ka, creativeMarks.kha, creativeMarks.ga];
    c.subQuestions.forEach((sub, idx) => {
      const ref = `${code}-${sub.label}`;
      entries.push({
        questionRef: ref,
        groupCode: code,
        questionId: c.id,
        subLabel: sub.label,
        displayLabel: `সৃজনশীল ${toBengaliDigits(String(c.serial).padStart(2, '0'))} (${sub.label})`,
        chapterId: c.chapterId,
        chapterName: chName,
        questionTypeCategory: detectQuestionCategory(c.chapterId, `${c.stimulus} ${sub.prompt}`),
        promptText: `উদ্দীপক: ${c.stimulus}\nউপপ্রশ্ন (${sub.label}): ${sub.prompt}`,
        modelAnswer: sub.finalAnswer,
        solutionSteps: sub.solutionSteps,
        maxMarks: subM[idx] || sub.defaultMarks,
      });
    });
  }

  for (const s of SHORT_QUESTIONS) {
    const ref = `S${String(s.serial).padStart(2, '0')}`;
    const chName = CHAPTER_MAP[s.chapterId]?.name || `অধ্যায় ${toBengaliDigits(s.chapterId)}`;
    entries.push({
      questionRef: ref,
      groupCode: ref,
      questionId: s.id,
      subLabel: '',
      displayLabel: `সংক্ষিপ্ত ${toBengaliDigits(String(s.serial).padStart(2, '0'))}`,
      chapterId: s.chapterId,
      chapterName: chName,
      questionTypeCategory: detectQuestionCategory(s.chapterId, s.question),
      promptText: s.question,
      modelAnswer: s.modelAnswer,
      solutionSteps: [s.explanation],
      maxMarks: shortMark,
    });
  }

  for (const f of FILL_QUESTIONS) {
    const ref = `F${String(f.serial).padStart(2, '0')}`;
    const chName = CHAPTER_MAP[f.chapterId]?.name || `অধ্যায় ${toBengaliDigits(f.chapterId)}`;
    entries.push({
      questionRef: ref,
      groupCode: ref,
      questionId: f.id,
      subLabel: '',
      displayLabel: `শূন্যস্থান ${toBengaliDigits(String(f.serial).padStart(2, '0'))}`,
      chapterId: f.chapterId,
      chapterName: chName,
      questionTypeCategory: detectQuestionCategory(f.chapterId, f.question),
      promptText: f.question,
      modelAnswer: f.displayAnswer,
      solutionSteps: [f.explanation],
      maxMarks: fillMark,
    });
  }

  for (const m of MCQ_QUESTIONS) {
    const ref = `M${String(m.serial).padStart(2, '0')}`;
    const chName = CHAPTER_MAP[m.chapterId]?.name || `অধ্যায় ${toBengaliDigits(m.chapterId)}`;
    entries.push({
      questionRef: ref,
      groupCode: ref,
      questionId: m.id,
      subLabel: '',
      displayLabel: `MCQ ${toBengaliDigits(String(m.serial).padStart(2, '0'))}`,
      chapterId: m.chapterId,
      chapterName: chName,
      questionTypeCategory: detectQuestionCategory(m.chapterId, m.question),
      promptText: `${m.question} (বিকল্প: ${m.options.join(' / ')})`,
      modelAnswer: m.options[m.correctIndex],
      solutionSteps: [m.explanation],
      maxMarks: mcqMark,
    });
  }

  return entries;
}

export function expandGroupOrRef(inputRef: string, allEntries: QuestionRefEntry[]): string[] {
  const clean = inputRef.trim().toUpperCase();
  if (!clean) return [];
  const exact = allEntries.filter((e) => e.questionRef.toUpperCase() === clean);
  if (exact.length > 0) return exact.map((e) => e.questionRef);
  const byGroup = allEntries.filter((e) => e.groupCode.toUpperCase() === clean);
  if (byGroup.length > 0) return byGroup.map((e) => e.questionRef);
  return [];
}

export function buildGeminiQuestionsPayload(
  selectedRefs: string[],
  pattern: ExamPatternConfig
) {
  const all = getAllQuestionRefEntries(pattern);
  const selectedSet = new Set<string>();
  for (const raw of selectedRefs) {
    for (const r of expandGroupOrRef(raw, all)) {
      selectedSet.add(r);
    }
  }

  const chosen =
    selectedSet.size > 0
      ? all.filter((e) => selectedSet.has(e.questionRef))
      : all.filter(
          (e) => e.questionRef.startsWith('C') || e.questionRef.startsWith('S')
        );

  return chosen.map((e) => ({
    questionRef: e.questionRef,
    questionId: e.questionId,
    subLabel: e.subLabel,
    chapterId: e.chapterId,
    chapterName: e.chapterName,
    questionTypeCategory: e.questionTypeCategory,
    promptText: e.promptText,
    modelAnswer: e.modelAnswer,
    solutionSteps: e.solutionSteps,
    maxMarks: e.maxMarks,
  }));
}

export function resolveQuestionIdFromRef(questionRef: string, fallbackId?: string): string {
  if (fallbackId && QUESTION_MAP[fallbackId]) return fallbackId;
  const norm = questionRef.trim().toUpperCase();
  const cMatch = /^C(\d{1,2})/.exec(norm);
  if (cMatch) {
    const id = `creative-${cMatch[1].padStart(2, '0')}`;
    if (QUESTION_MAP[id]) return id;
  }
  const sMatch = /^S(\d{1,2})/.exec(norm);
  if (sMatch) {
    const id = `short-${sMatch[1].padStart(2, '0')}`;
    if (QUESTION_MAP[id]) return id;
  }
  const fMatch = /^F(\d{1,2})/.exec(norm);
  if (fMatch) {
    const id = `fill-${fMatch[1].padStart(2, '0')}`;
    if (QUESTION_MAP[id]) return id;
  }
  const mMatch = /^M(\d{1,2})/.exec(norm);
  if (mMatch) {
    const id = `mcq-${mMatch[1].padStart(2, '0')}`;
    if (QUESTION_MAP[id]) return id;
  }
  return fallbackId || questionRef;
}

export function estimateTotalMaxMarks(
  pageQuestionRefs: string[][],
  pattern: ExamPatternConfig
): number {
  const all = getAllQuestionRefEntries(pattern);
  const map = new Map(all.map((e) => [e.questionRef, e.maxMarks]));
  const uniqueRefs = new Set<string>();
  for (const list of pageQuestionRefs) {
    for (const r of list) {
      for (const expanded of expandGroupOrRef(r, all)) {
        uniqueRefs.add(expanded);
      }
    }
  }
  if (uniqueRefs.size === 0) return 0;
  let sum = 0;
  uniqueRefs.forEach((r) => {
    sum += map.get(r) || 0;
  });
  return sum;
}
