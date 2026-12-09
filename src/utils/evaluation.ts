import { CHAPTER_MAP } from '../data/chapters';
import { QUESTION_MAP } from '../data/questions';
import {
  ActiveExamSession,
  ChapterScoreSummary,
  ExamPatternConfig,
  ExamResultRecord,
  SectionScoreSummary,
  SelfMark,
  StudentAnswerEntry,
  StudentProfile,
} from '../types';
import { isFillAnswerCorrect, toBengaliDigits, toEnglishDigits } from './bengali';

export function getCreativeMarksFromPattern(pattern: ExamPatternConfig): {
  ka: number;
  kha: number;
  ga: number;
} {
  const ka = Number(toEnglishDigits(pattern.creativeKaMarks)) || 2;
  const kha = Number(toEnglishDigits(pattern.creativeKhaMarks)) || 3;
  const ga = Number(toEnglishDigits(pattern.creativeGaMarks)) || 3;
  return { ka, kha, ga };
}

export function autoSuggestCreativeSubMark(
  userText: string | undefined,
  acceptedNumericAnswers: string[] | undefined
): SelfMark | undefined {
  if (!userText || !userText.trim()) return undefined;
  if (!acceptedNumericAnswers || acceptedNumericAnswers.length === 0) return undefined;
  return isFillAnswerCorrect(userText, acceptedNumericAnswers) ? 'correct' : 'wrong';
}

export function computeBengaliGrade(percentage: number): string {
  if (percentage >= 80) return 'A+ (অসাধারণ)';
  if (percentage >= 70) return 'A (চমৎকার)';
  if (percentage >= 60) return 'A- (ভালো)';
  if (percentage >= 50) return 'B (সন্তোষজনক)';
  if (percentage >= 33) return 'C (আরও অনুশীলন চাই)';
  return 'D (নিয়মিত অনুশীলন প্রয়োজন)';
}

export function evaluateExamSession(
  session: ActiveExamSession,
  profile: StudentProfile,
  pattern: ExamPatternConfig
): ExamResultRecord {
  const creativeMarks = getCreativeMarksFromPattern(pattern);

  let totalMarks = 0;
  let obtainedMarks = 0;
  let correctCount = 0;
  let partialCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const wrongQuestionIds: string[] = [];

  const sectionScores: Record<string, SectionScoreSummary> = {};
  const ensureSection = (key: string, label: string) => {
    if (!sectionScores[key]) {
      sectionScores[key] = {
        label,
        totalMarks: 0,
        obtainedMarks: 0,
        totalCount: 0,
        correctCount: 0,
        partialCount: 0,
        wrongCount: 0,
        unansweredCount: 0,
      };
    }
    return sectionScores[key];
  };

  const chapterScores: Record<string, ChapterScoreSummary> = {};
  const ensureChapter = (chapterId: number) => {
    const key = String(chapterId);
    if (!chapterScores[key]) {
      chapterScores[key] = {
        chapterId,
        chapterName: CHAPTER_MAP[chapterId]?.shortName || `অধ্যায় ${toBengaliDigits(chapterId)}`,
        totalMarks: 0,
        obtainedMarks: 0,
        accuracyPercent: 0,
        correctCount: 0,
        wrongCount: 0,
        unansweredCount: 0,
      };
    }
    return chapterScores[key];
  };

  for (const qId of session.questionIds) {
    const q = QUESTION_MAP[qId];
    if (!q) continue;
    const entry: StudentAnswerEntry = session.answers[qId] || { questionId: qId };
    const ch = ensureChapter(q.chapterId);

    if (q.type === 'mcq') {
      const sec = ensureSection('mcq', 'বহুনির্বাচনি (MCQ)');
      const maxM = 1;
      totalMarks += maxM;
      sec.totalMarks += maxM;
      sec.totalCount += 1;
      ch.totalMarks += maxM;

      if (entry.mcqSelected === undefined || entry.mcqSelected === null) {
        unansweredCount += 1;
        sec.unansweredCount += 1;
        ch.unansweredCount += 1;
        wrongQuestionIds.push(q.id);
      } else if (entry.mcqSelected === q.correctIndex) {
        obtainedMarks += maxM;
        correctCount += 1;
        sec.obtainedMarks += maxM;
        sec.correctCount += 1;
        ch.obtainedMarks += maxM;
        ch.correctCount += 1;
      } else {
        const penalty = session.negativeMarking ? 0.25 : 0;
        obtainedMarks -= penalty;
        wrongCount += 1;
        sec.obtainedMarks -= penalty;
        sec.wrongCount += 1;
        ch.obtainedMarks -= penalty;
        ch.wrongCount += 1;
        wrongQuestionIds.push(q.id);
      }
    } else if (q.type === 'fill') {
      const sec = ensureSection('fill', 'শূন্যস্থান পূরণ');
      const maxM = 1;
      totalMarks += maxM;
      sec.totalMarks += maxM;
      sec.totalCount += 1;
      ch.totalMarks += maxM;

      const ans = entry.textAnswer?.trim() || '';
      if (!ans) {
        unansweredCount += 1;
        sec.unansweredCount += 1;
        ch.unansweredCount += 1;
        wrongQuestionIds.push(q.id);
      } else if (isFillAnswerCorrect(ans, q.acceptedAnswers)) {
        obtainedMarks += maxM;
        correctCount += 1;
        sec.obtainedMarks += maxM;
        sec.correctCount += 1;
        ch.obtainedMarks += maxM;
        ch.correctCount += 1;
      } else {
        wrongCount += 1;
        sec.wrongCount += 1;
        ch.wrongCount += 1;
        wrongQuestionIds.push(q.id);
      }
    } else if (q.type === 'short') {
      const sec = ensureSection('short', 'সংক্ষিপ্ত প্রশ্ন');
      const maxM = 1;
      totalMarks += maxM;
      sec.totalMarks += maxM;
      sec.totalCount += 1;
      ch.totalMarks += maxM;

      const hasWritten = Boolean(entry.textAnswer?.trim());
      const mark = entry.shortSelfMark;
      if (!hasWritten && !mark) {
        unansweredCount += 1;
        sec.unansweredCount += 1;
        ch.unansweredCount += 1;
        wrongQuestionIds.push(q.id);
      } else if (mark === 'correct') {
        obtainedMarks += 1;
        correctCount += 1;
        sec.obtainedMarks += 1;
        sec.correctCount += 1;
        ch.obtainedMarks += 1;
        ch.correctCount += 1;
      } else if (mark === 'partial') {
        obtainedMarks += 0.5;
        partialCount += 1;
        sec.obtainedMarks += 0.5;
        sec.partialCount += 1;
        ch.obtainedMarks += 0.5;
        wrongQuestionIds.push(q.id);
      } else {
        wrongCount += 1;
        sec.wrongCount += 1;
        ch.wrongCount += 1;
        wrongQuestionIds.push(q.id);
      }
    } else if (q.type === 'creative') {
      const sec = ensureSection('creative', 'সৃজনশীল বড় প্রশ্ন');
      const subMarks = [creativeMarks.ka, creativeMarks.kha, creativeMarks.ga];
      const qMax = subMarks[0] + subMarks[1] + subMarks[2];
      totalMarks += qMax;
      sec.totalMarks += qMax;
      sec.totalCount += 1;
      ch.totalMarks += qMax;

      let qGot = 0;
      let anyWritten = false;
      let allCorrect = true;

      q.subQuestions.forEach((sub, idx) => {
        const m = subMarks[idx];
        const written = entry.creativeAnswers?.[sub.label]?.trim() || '';
        if (written) anyWritten = true;
        const selfMark =
          entry.creativeSelfMarks?.[sub.label] ||
          autoSuggestCreativeSubMark(written, sub.acceptedNumericAnswers);

        if (selfMark === 'correct') {
          qGot += m;
        } else if (selfMark === 'partial') {
          qGot += Number((m * 0.5).toFixed(2));
          allCorrect = false;
        } else {
          allCorrect = false;
        }
      });

      obtainedMarks += qGot;
      sec.obtainedMarks += qGot;
      ch.obtainedMarks += qGot;

      if (!anyWritten && qGot === 0) {
        unansweredCount += 1;
        sec.unansweredCount += 1;
        ch.unansweredCount += 1;
        wrongQuestionIds.push(q.id);
      } else if (allCorrect) {
        correctCount += 1;
        sec.correctCount += 1;
        ch.correctCount += 1;
      } else if (qGot > 0) {
        partialCount += 1;
        sec.partialCount += 1;
        wrongQuestionIds.push(q.id);
      } else {
        wrongCount += 1;
        sec.wrongCount += 1;
        ch.wrongCount += 1;
        wrongQuestionIds.push(q.id);
      }
    }
  }

  for (const ch of Object.values(chapterScores)) {
    ch.obtainedMarks = Math.max(0, Number(ch.obtainedMarks.toFixed(2)));
    ch.accuracyPercent =
      ch.totalMarks > 0 ? Math.max(0, Math.min(100, Math.round((ch.obtainedMarks / ch.totalMarks) * 100))) : 0;
  }

  const safeObtained = Math.max(0, Number(obtainedMarks.toFixed(2)));
  const percentage =
    totalMarks > 0 ? Math.max(0, Math.min(100, Math.round((safeObtained / totalMarks) * 100))) : 0;

  const elapsedSeconds = Math.max(
    1,
    session.durationMinutes * 60 - session.remainingSeconds
  );

  return {
    id: `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    uid: profile.uid,
    studentName: profile.name,
    studentMobile: profile.mobile,
    examMode: session.mode,
    examTitle: session.title,
    chapterId: session.chapterId,
    totalMarks,
    obtainedMarks: safeObtained,
    percentage,
    grade: computeBengaliGrade(percentage),
    correctCount,
    partialCount,
    wrongCount,
    unansweredCount,
    durationSeconds: elapsedSeconds,
    sectionScores,
    chapterScores,
    wrongQuestionIds,
    questionIds: session.questionIds,
    answersSnapshot: session.answers,
    createdAtIso: new Date().toISOString(),
  };
}

const CHAPTER_TIPS: Record<number, string> = {
  1: 'বড় সংখ্যার গুণ ও ভাগে ২৫ বা ১০০ দিয়ে সহজ কৌশল (যেমন: ২৫ = ১০০ ÷ ৪) এবং গুণ্য-গুণক-গুণফল সূত্র প্রতিদিন অনুশীলন করো।',
  2: 'খোলা বাক্যে অক্ষর প্রতীক ‘ক’ আলাদা করে সমীকরণ সমাধান করার ধাপগুলো লিখে লিখে অনুশীলন করো।',
  3: 'মৌলিক সংখ্যা চেনা এবং ল.সা.গু ও গ.সা.গু-এর বাস্তব কথার অঙ্কগুলো (টাইলস, দল অনুশীলন) আলাদা করে চর্চা করো।',
  4: 'ভগ্নাংশের সমহর করা, মিশ্র থেকে অপ্রকৃত ভগ্নাংশে নেওয়া এবং ভগ্নাংশের যোগ-বিয়োগে লব-হর সতর্কতার সাথে মেলাও।',
  5: 'দশমিক বিন্দুর অবস্থান ঠিক রাখা এবং ১০/১০০ দিয়ে গুণ-ভাগে ডানে-বামে ঘর সরানোর নিয়ম ঝালাই করো।',
  6: 'শতকরাকে ভগ্নাংশে রূপান্তর, ছাড় ও লাভ-ক্ষতির অঙ্কে মূল দাম ১০০ টাকা ধরে ঐকিক নিয়ম প্রয়োগ করো।',
  7: 'গড় = মোট যোগফল ÷ সংখ্যার সংখ্যা — এই সূত্রের তিনটি রূপই ব্যবহার করে অঙ্ক সমাধান করো।',
  8: 'কিলো-হেক্টো-ডেকা-মিটার/লিটার/গ্রামের ধাপ এবং ১২ ও ২৪ ঘণ্টার সময়সূচির রূপান্তর মুখস্থ করে অনুশীলন করো।',
  9: 'আয়ত, বর্গ, সামান্তরিক ও বৃত্তের ক্ষেত্রফল-পরিসীমার সূত্র এবং রাস্তাবাদে ভেতরের ক্ষেত্রফলের অঙ্কগুলো বারবার করো।',
  10: 'সর্বোচ্চ ও সর্বনিম্ন মান বের করে পরিসর নির্ণয়, শ্রেণিবিন্যাস ও আয়তলেখের সারণি তৈরি অনুশীলন করো।',
};

export interface ImprovementAdvice {
  weakChapters: { chapterId: number; name: string; accuracy: number; tip: string }[];
  strongChapters: { chapterId: number; name: string; accuracy: number }[];
  errorTypeSummary: string;
  sevenDayRoutine: string[];
  previousComparison: string;
}

export function generateImprovementAdvice(
  result: ExamResultRecord,
  previousResults: ExamResultRecord[]
): ImprovementAdvice {
  const chapters = Object.values(result.chapterScores);

  const weakChapters = chapters
    .filter((c) => c.accuracyPercent < 50)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
    .map((c) => ({
      chapterId: c.chapterId,
      name: CHAPTER_MAP[c.chapterId]?.name || c.chapterName,
      accuracy: c.accuracyPercent,
      tip: CHAPTER_TIPS[c.chapterId] || 'এই অধ্যায়ের মূল সূত্র ও উদাহরণগুলো আবার পড়ে অনুশীলন করো।',
    }));

  const strongChapters = chapters
    .filter((c) => c.accuracyPercent >= 80)
    .sort((a, b) => b.accuracyPercent - a.accuracyPercent)
    .map((c) => ({
      chapterId: c.chapterId,
      name: CHAPTER_MAP[c.chapterId]?.name || c.chapterName,
      accuracy: c.accuracyPercent,
    }));

  let errorTypeSummary = '';
  if (result.unansweredCount > result.wrongCount && result.unansweredCount > 0) {
    errorTypeSummary =
      'তোমার বেশিরভাগ নম্বর বাদ পড়েছে উত্তর না দেওয়ার কারণে (সময়ের অভাব বা দ্বিধা)। সহজ প্রশ্নগুলো আগে দ্রুত শেষ করার অভ্যাস করো।';
  } else if (result.wrongCount > 0 && result.percentage >= 65) {
    errorTypeSummary =
      'মূল ধারণা তোমার ভালো, তবে কিছু অসাবধানতামূলক ভুল (হিসাব বা দশমিক/একক ভুল) হয়েছে। উত্তর দেওয়ার পর একবার মিলিয়ে দেখো।';
  } else if (result.wrongCount > 0) {
    errorTypeSummary =
      'কিছু অধ্যায়ে ধারণাগত ঘাটতি রয়েছে। ভুল প্রশ্নের ব্যাখ্যাগুলো মনোযোগ দিয়ে পড়ে ভুল-সংশোধন মোডে পুনরায় অনুশীলন করো।';
  } else {
    errorTypeSummary = 'দারুণ! কোনো ভুল বা উত্তরহীন প্রশ্ন নেই—তোমার মনোযোগ ও নির্ভুলতা প্রশংসনীয়।';
  }

  const weak1 = weakChapters[0]?.name || 'গুণিতক ও গুণনীয়ক';
  const weak2 = weakChapters[1]?.name || 'ভগ্নাংশ ও শতকরা';
  const weak3 = weakChapters[2]?.name || 'জ্যামিতি ও পরিমাপ';

  const sevenDayRoutine = [
    `দিন ১: ${weak1}-এর সূত্রগুলো খাতায় লিখে ১০টি সহজ প্রশ্ন অনুশীলন করো।`,
    `দিন ২: ভুল-সংশোধন মোড থেকে আগের ভুল করা সব প্রশ্ন একবার আয়ত্ত করো।`,
    `দিন ৩: ${weak2}-এর ভগ্নাংশ, দশমিক ও শতকরার মূল নিয়ম বুঝে ১৫টি অঙ্ক করো।`,
    `দিন ৪: সৃজনশীল (ক, খ, গ) অংশ থেকে ২টি বড় প্রশ্ন ঘড়ি ধরে নিজে সমাধান করো।`,
    `দিন ৫: ${weak3}-এর একক রূপান্তর, পরিসীমা ও ক্ষেত্রফল ঝালাই করো।`,
    `দিন ৬: বিভাগভিত্তিক MCQ ও শূন্যস্থান পূরণ থেকে ১টি পূর্ণ সময়বদ্ধ পরীক্ষা দাও।`,
    `দিন ৭: নোটবুকের নোটগুলো রিভিশন দিয়ে পূর্ণাঙ্গ অনুশীলন করে নিজের উন্নতি দেখো।`,
  ];

  const prevSame = previousResults.find((r) => r.id !== result.id);
  let previousComparison = 'এটি তোমার প্রথম সংরক্ষিত পরীক্ষা—পরবর্তী চেষ্টায় এই নম্বরের সাথে তুলনা দেখতে পাবে!';
  if (prevSame) {
    const diff = result.percentage - prevSame.percentage;
    if (diff > 0) {
      previousComparison = `আগের চেষ্টার (${toBengaliDigits(prevSame.percentage)}%) তুলনায় তোমার নম্বর ${toBengaliDigits(diff)}% বেড়েছে! দারুণ অগ্রগতি।`;
    } else if (diff < 0) {
      previousComparison = `আগের চেষ্টার (${toBengaliDigits(prevSame.percentage)}%) তুলনায় এবার ${toBengaliDigits(Math.abs(diff))}% কম হয়েছে। দুর্বল অধ্যায়গুলো রিভিশন দিলে দ্রুত উন্নতি হবে।`;
    } else {
      previousComparison = `আগের চেষ্টার (${toBengaliDigits(prevSame.percentage)}%) সমান নম্বর পেয়েছ। আরেকটু অনুশীলনে আরও এগিয়ে যাবে!`;
    }
  }

  return {
    weakChapters,
    strongChapters,
    errorTypeSummary,
    sevenDayRoutine,
    previousComparison,
  };
}
