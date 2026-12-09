export type QuestionType = 'mcq' | 'fill' | 'short' | 'creative';

export type DifficultyLevel = 'সহজ' | 'মধ্যম' | 'কঠিন';

export interface ChapterInfo {
  id: number;
  name: string;
  shortName: string;
  description: string;
  gradientClass: string;
  accentHex: string;
  badgeTextClass: string;
}

export interface BaseQuestion {
  id: string;
  serial: number;
  chapterId: number;
  type: QuestionType;
  difficulty: DifficultyLevel;
  explanation: string;
}

export interface McqQuestion extends BaseQuestion {
  type: 'mcq';
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface FillQuestion extends BaseQuestion {
  type: 'fill';
  question: string;
  acceptedAnswers: string[];
  displayAnswer: string;
}

export interface ShortQuestion extends BaseQuestion {
  type: 'short';
  question: string;
  modelAnswer: string;
}

export interface CreativeSubQuestion {
  label: 'ক' | 'খ' | 'গ';
  prompt: string;
  solutionSteps: string[];
  finalAnswer: string;
  acceptedNumericAnswers?: string[];
  defaultMarks: number;
}

export interface CreativeQuestion extends BaseQuestion {
  type: 'creative';
  stimulus: string;
  subQuestions: [CreativeSubQuestion, CreativeSubQuestion, CreativeSubQuestion];
}

export type AnyQuestion = McqQuestion | FillQuestion | ShortQuestion | CreativeQuestion;

export type ExamMode =
  | 'full_mock'
  | 'section_mcq'
  | 'section_fill'
  | 'section_short'
  | 'section_creative'
  | 'chapter_practice'
  | 'wrong_revision';

export type SelfMark = 'correct' | 'partial' | 'wrong';

export interface CreativeAnswerMap {
  ক?: string;
  খ?: string;
  গ?: string;
}

export interface CreativeSelfMarkMap {
  ক?: SelfMark;
  খ?: SelfMark;
  গ?: SelfMark;
}

export interface StudentAnswerEntry {
  questionId: string;
  mcqSelected?: number | null;
  textAnswer?: string;
  creativeAnswers?: CreativeAnswerMap;
  shortSelfMark?: SelfMark;
  creativeSelfMarks?: CreativeSelfMarkMap;
  flaggedForReview?: boolean;
}

export interface ActiveExamSession {
  sessionId: string;
  mode: ExamMode;
  title: string;
  chapterId: number;
  questionIds: string[];
  answers: Record<string, StudentAnswerEntry>;
  startedAtMs: number;
  durationMinutes: number;
  remainingSeconds: number;
  negativeMarking: boolean;
  currentIndex: number;
}

export interface SectionScoreSummary {
  label: string;
  totalMarks: number;
  obtainedMarks: number;
  totalCount: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
}

export interface ChapterScoreSummary {
  chapterId: number;
  chapterName: string;
  totalMarks: number;
  obtainedMarks: number;
  accuracyPercent: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
}

export interface ExamResultRecord {
  id: string;
  uid: string;
  studentName: string;
  studentMobile: string;
  examMode: ExamMode;
  examTitle: string;
  chapterId: number;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  grade: string;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  durationSeconds: number;
  sectionScores: Record<string, SectionScoreSummary>;
  chapterScores: Record<string, ChapterScoreSummary>;
  wrongQuestionIds: string[];
  questionIds?: string[];
  answersSnapshot?: Record<string, StudentAnswerEntry>;
  createdAtIso: string;
  pendingSync?: boolean;
  ownerUid?: string;
  recoveryKey?: string;
}

export interface StudentProfile {
  uid: string;
  name: string;
  mobile: string;
  mobileOwner?: 'guardian' | 'self';
  school: string;
  district: string;
  guardianConsent: boolean;
  class6Interest: boolean;
  pinHash: string;
  recoveryKey: string;
  createdAtIso: string;
}

export interface SocialLinkItem {
  name: string;
  url: string;
}

export interface ExamPatternConfig {
  subject: string;
  totalMarks: string;
  durationMinutes: string;
  mcqCount: string;
  mcqMarksEach: string;
  fillCount: string;
  fillMarksEach: string;
  shortCount: string;
  shortMarksEach: string;
  creativeCount: string;
  creativeKaMarks: string;
  creativeKhaMarks: string;
  creativeGaMarks: string;
  otherSectionsNote: string;
}

export interface AppConfig {
  appTitle: string;
  appUrl: string;
  teacherEmails: string[];
  facebookPages: SocialLinkItem[];
  youtubeChannels: SocialLinkItem[];
  class6WhatsappLink: string;
  class6FacebookGroupLink: string;
  examPattern: ExamPatternConfig;
}

export type RainbowThemeId =
  | 'violet'
  | 'indigo'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'custom';

export interface ThemeSettings {
  mode: 'light' | 'dark';
  rainbowId: RainbowThemeId;
  customColor: string;
}

export type AppView =
  | 'home'
  | 'exam'
  | 'result'
  | 'revision'
  | 'notebook'
  | 'my_notebooks'
  | 'guide'
  | 'privacy'
  | 'teacher_settings'
  | 'teacher_inbox'
  | 'coverage_report';

export type RedInkAnnotationType = 'tick' | 'cross' | 'underline' | 'circle' | 'margin_note';

export interface RedInkAnnotation {
  id: string;
  pageNumber: number;
  type: RedInkAnnotationType;
  box_2d: [number, number, number, number];
  text: string;
  questionRef: string;
  source: 'ai' | 'teacher';
}

export type AiVerdict = 'correct' | 'partial' | 'wrong' | 'unreadable';

export type TeacherVerificationStatus =
  | 'ai_proposed'
  | 'teacher_confirmed'
  | 'teacher_overridden'
  | 'reevaluated_changed';

export type QuestionTypeCategory = 'numeric' | 'verbal' | 'geometry';

export interface EvaluationItem {
  itemId: string;
  pageNumber: number;
  questionRef: string;
  questionId: string;
  subLabel: string;
  chapterId: number;
  chapterName: string;
  questionTypeCategory: QuestionTypeCategory;
  detectedText: string;
  aiVerdict: AiVerdict;
  aiProposedMarks: number | null;
  maxMarks: number;
  bengaliComment: string;
  confidence: number;
  carryForwardApplied: boolean;
  needsTeacherReview: boolean;
  teacherStatus: TeacherVerificationStatus;
  teacherVerdict?: AiVerdict;
  teacherMarks?: number | null;
  teacherNote?: string;
  reevalPreviousNote?: string;
  annotations: RedInkAnnotation[];
}

export interface DetectedPageMapping {
  pageNumber: number;
  detectedRefs: string[];
  needsTeacherConfirmation: boolean;
  note: string;
}

export interface TeacherDecisionLogEntry {
  itemId: string;
  questionRef: string;
  action: 'confirmed' | 'overridden' | 'later' | 'reevaluated' | 'batch_approved';
  prevVerdict: AiVerdict;
  newVerdict: AiVerdict;
  prevMarks: number | null;
  newMarks: number | null;
  note: string;
  timestampIso: string;
}

export interface ApprovedItemSummary {
  questionRef: string;
  questionId: string;
  chapterName: string;
  verdict: AiVerdict;
  marks: number;
  maxMarks: number;
  comment: string;
}

export interface NotebookPageSummary {
  pageNumber: number;
  questionRefs: string[];
}

export interface NotebookPageData {
  pageId: string;
  pageNumber: number;
  questionRefs: string[];
  imageDataUrl: string;
  width: number;
  height: number;
  createdAtIso?: string;
}

export type NotebookStatus = 'new' | 'ai_evaluated' | 'teacher_approved';

export interface NotebookSubmission {
  id: string;
  studentUid: string;
  studentMobile: string;
  recoveryKey: string;
  studentName: string;
  recipientType: 'guardian' | 'self';
  examTitle: string;
  status: NotebookStatus;
  pageCount: number;
  pageSummaries: NotebookPageSummary[];
  totalMaxMarks: number;
  isTeacherApproved: boolean;
  isProvisionalAiReturned: boolean;
  approvedMarks: number;
  approvedFeedbackForStudent: string;
  approvedAnnotations: RedInkAnnotation[];
  approvedItemSummaries: ApprovedItemSummary[];
  approvedWrongQuestionIds: string[];
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TeacherNotebookReview {
  notebookId: string;
  items: EvaluationItem[];
  aiTotalMarks: number;
  finalTotalMarks: number;
  totalMaxMarks: number;
  strengths: string[];
  improvements: string[];
  outOfBoundsWarnings: string[];
  detectedPageMappings: DetectedPageMapping[];
  decisionLog: TeacherDecisionLogEntry[];
  teacherSummaryMsg: string;
  studentFeedbackMsg: string;
  guardianMessageMsg: string;
  whatsappSent: boolean;
  whatsappSentAtIso?: string;
  teacherPreMarks?: Record<string, number>;
  approvedBy: string;
  updatedAtIso?: string;
}

export interface TeacherRule {
  id: string;
  questionRef: string;
  ruleText: string;
  active: boolean;
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface GradingConfig {
  answerOnlyRule: 'full' | 'partial';
  unitDeduction: 'none' | 'half' | 'one';
  carryForwardCredit: boolean;
  allowUnapprovedReturn: boolean;
}
