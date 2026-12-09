import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GenerateContentResponse, GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const PRIMARY_TEACHER_EMAIL = 'engabdussalam.salama@gmail.com';
const GEMINI_MODEL = 'gemini-4-hydrogen';

interface AuthenticatedRequest extends Request {
  teacherEmail?: string;
}

async function isEmailInTeacherAccess(email: string, idToken: string): Promise<boolean> {
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/appSettings/teacherAccess`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return false;
    const json = (await res.json()) as {
      fields?: {
        teacherEmails?: {
          arrayValue?: { values?: Array<{ stringValue?: string }> };
        };
      };
    };
    const values = json?.fields?.teacherEmails?.arrayValue?.values || [];
    return values.some(
      (v) => typeof v.stringValue === 'string' && v.stringValue.toLowerCase() === email.toLowerCase()
    );
  } catch {
    return false;
  }
}

async function requireTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'অনুমোদন টোকেন পাওয়া যায়নি। শিক্ষক হিসেবে লগইন করুন।' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'অনুমোদন টোকেন খালি। শিক্ষক হিসেবে লগইন করুন।' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true) {
      res.status(403).json({
        error: 'শুধুমাত্র যাচাইকৃত Google ইমেইলধারী অনুমোদিত শিক্ষক AI পরীক্ষক ব্যবহার করতে পারবেন।',
      });
      return;
    }

    if (email === PRIMARY_TEACHER_EMAIL) {
      req.teacherEmail = email;
      next();
      return;
    }

    const allowlisted = await isEmailInTeacherAccess(email, idToken);
    if (!allowlisted) {
      res.status(403).json({
        error: 'এই ইমেইলটি শিক্ষক প্যানেলের জন্য অনুমোদিত নয়।',
      });
      return;
    }

    req.teacherEmail = email;
    next();
  } catch {
    res.status(401).json({
      error: 'আপনার লগইন সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার শিক্ষক লগইন করুন।',
    });
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('MISSING_GEMINI_API_KEY');
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('MISSING_GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। Settings > Secrets প্যানেল পরীক্ষা করুন।',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429') || raw.toLowerCase().includes('quota')) {
    return {
      status: 429,
      message:
        'Gemini API-র কোটা সাময়িকভাবে শেষ হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন অথবা Settings > Secrets-এ API key পরীক্ষা করুন।',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'API key সঠিক নয় বা অনুমোদিত নয়। Settings > Secrets প্যানেল পরীক্ষা করুন।',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'নির্বাচিত AI মডেল পাওয়া যায়নি। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
    };
  }
  return {
    status: 500,
    message: 'AI মূল্যায়ন প্রক্রিয়ায় সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
  };
}

async function callGeminiWithRetry(
  fn: () => Promise<GenerateContentResponse>,
  retries = 2
): Promise<GenerateContentResponse> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return {
    mimeType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
    data: match[2],
  };
}

interface IncomingPageInput {
  pageNumber: number;
  imageDataUrl: string;
  questionRefs: string[];
}

interface IncomingQuestionContext {
  questionRef: string;
  questionId: string;
  subLabel?: string;
  chapterId: number;
  chapterName: string;
  questionTypeCategory: 'numeric' | 'verbal' | 'geometry';
  promptText: string;
  modelAnswer: string;
  solutionSteps: string[];
  maxMarks: number;
}

interface IncomingPolicy {
  answerOnlyRule: 'full' | 'partial';
  unitDeduction: 'none' | 'half' | 'one';
  carryForwardCredit: boolean;
}

interface IncomingRule {
  questionRef: string;
  ruleText: string;
}

function clampMarks(raw: unknown, maxMarks: number, isUnreadable: boolean): number | null {
  if (isUnreadable) return null;
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  const clamped = Math.max(0, Math.min(maxMarks, n));
  return Math.round(clamped * 4) / 4;
}

function sanitizeAnnotations(
  rawAnnotations: unknown,
  questionRef: string,
  defaultPage: number,
  outOfBoundsWarnings: string[]
) {
  if (!Array.isArray(rawAnnotations)) return [];
  const valid: Array<{
    id: string;
    pageNumber: number;
    type: 'tick' | 'cross' | 'underline' | 'circle' | 'margin_note';
    box_2d: [number, number, number, number];
    text: string;
    questionRef: string;
    source: 'ai';
  }> = [];

  rawAnnotations.forEach((ann, idx) => {
    if (!ann || typeof ann !== 'object') return;
    const obj = ann as Record<string, unknown>;
    const box = obj.box_2d;
    const pageNumber = Number(obj.pageNumber) || defaultPage;
    if (!Array.isArray(box) || box.length !== 4) {
      outOfBoundsWarnings.push(
        `পৃষ্ঠা ${pageNumber}-এ ${questionRef} প্রশ্নের একটি চিহ্নের অবস্থান অবৈধ হওয়ায় তা বাদ দেওয়া হয়েছে।`
      );
      return;
    }
    const [ymin, xmin, ymax, xmax] = box.map(Number);
    const allFinite = [ymin, xmin, ymax, xmax].every((v) => Number.isFinite(v));
    const inRange =
      allFinite &&
      ymin >= 0 &&
      xmin >= 0 &&
      ymax <= 1000 &&
      xmax <= 1000 &&
      ymin < ymax &&
      xmin < xmax;

    if (!inRange) {
      outOfBoundsWarnings.push(
        `পৃষ্ঠা ${pageNumber}-এ ${questionRef} প্রশ্নের একটি চিহ্ন ছবির সীমার বাইরে যাওয়ায় তা বাদ দেওয়া হয়েছে।`
      );
      return;
    }

    const rawType = String(obj.type || 'margin_note');
    const type: 'tick' | 'cross' | 'underline' | 'circle' | 'margin_note' =
      rawType === 'tick' ||
      rawType === 'cross' ||
      rawType === 'underline' ||
      rawType === 'circle' ||
      rawType === 'margin_note'
        ? rawType
        : 'margin_note';

    valid.push({
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${idx}`,
      pageNumber,
      type,
      box_2d: [Math.round(ymin), Math.round(xmin), Math.round(ymax), Math.round(xmax)],
      text: String(obj.text || '').slice(0, 140),
      questionRef,
      source: 'ai',
    });
  });

  return valid;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.post('/api/ai/evaluate-notebook', requireTeacher, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { pages, questions, gradingPolicy, instructionRules } = req.body as {
        pages?: IncomingPageInput[];
        questions?: IncomingQuestionContext[];
        gradingPolicy?: IncomingPolicy;
        instructionRules?: IncomingRule[];
      };

      if (!Array.isArray(pages) || pages.length === 0 || pages.length > 12) {
        res.status(400).json({ error: 'কমপক্ষে ১টি এবং সর্বোচ্চ ১২টি পৃষ্ঠার ছবি পাঠাতে হবে।' });
        return;
      }
      if (!Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({ error: 'প্রশ্নপত্র ও উত্তর নির্দেশিকা পাওয়া যায়নি।' });
        return;
      }

      const policy: IncomingPolicy = {
        answerOnlyRule: gradingPolicy?.answerOnlyRule === 'full' ? 'full' : 'partial',
        unitDeduction:
          gradingPolicy?.unitDeduction === 'half' || gradingPolicy?.unitDeduction === 'one'
            ? gradingPolicy.unitDeduction
            : 'none',
        carryForwardCredit: gradingPolicy?.carryForwardCredit !== false,
      };

      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      for (const p of pages) {
        const parsed = parseDataUrl(p.imageDataUrl || '');
        if (!parsed) {
          res.status(400).json({
            error: `পৃষ্ঠা ${p.pageNumber}-এর ছবির ফরম্যাট সঠিক নয় (JPEG/PNG/WEBP প্রয়োজন)।`,
          });
          return;
        }
        parts.push({
          text: `হাতে লেখা খাতার পৃষ্ঠা নম্বর ${p.pageNumber}। শিক্ষার্থী এই পৃষ্ঠার জন্য নির্বাচিত প্রশ্ন নম্বর: ${
            Array.isArray(p.questionRefs) && p.questionRefs.length > 0
              ? p.questionRefs.join(', ')
              : 'নির্বাচন করা হয়নি — খাতার পৃষ্ঠায় লেখা প্রশ্ন নম্বর শনাক্ত করো'
          }`,
        });
        parts.push({
          inlineData: parsed,
        });
      }

      const rulesBlock =
        Array.isArray(instructionRules) && instructionRules.length > 0
          ? instructionRules
              .map((r) => `- [${r.questionRef}]: ${r.ruleText}`)
              .join('\n')
          : 'কোনো অতিরিক্ত স্থায়ী নিয়ম নেই।';

      const unitPolicyText =
        policy.unitDeduction === 'none'
          ? 'একক বাদ পড়লে নম্বর কাটবে না, শুধু মন্তব্যে একক লেখার কথা মনে করিয়ে দেবে।'
          : policy.unitDeduction === 'half'
          ? 'একক বাদ পড়লে ০.৫ নম্বর কাটবে এবং মন্তব্যে উল্লেখ করবে।'
          : 'একক বাদ পড়লে ১ নম্বর কাটবে এবং মন্তব্যে উল্লেখ করবে।';

      const answerOnlyText =
        policy.answerOnlyRule === 'full'
          ? 'সঠিক উত্তর থাকলে ধাপ না দেখালেও পূর্ণ নম্বর দেওয়া যাবে।'
          : 'ধাপ না দেখিয়ে শুধু উত্তর লিখলে আংশিক নম্বর (সর্বোচ্চ অর্ধেক) দেবে এবং ধাপ লেখার পরামর্শ দেবে।';

      const promptText = `
তুমি বাংলাদেশের পঞ্চম শ্রেণির প্রাথমিক বৃত্তি পরীক্ষা ২০২৬-এর গণিত বিষয়ের একজন স্নেহশীল ও নির্ভুল পরীক্ষক।
নিচে শিক্ষার্থীর হাতে লেখা খাতার ছবি, সংশ্লিষ্ট প্রশ্নপত্র, মডেল উত্তর, ধাপে ধাপে সমাধান, পূর্ণমান এবং মূল্যায়ন-নীতি দেওয়া হলো।

গুরুত্বপূর্ণ মূল্যায়ন-নীতি:
১. সঠিক চূড়ান্ত উত্তর ও সঠিক পদ্ধতি = পূর্ণ নম্বর।
২. পদ্ধতি সঠিক কিন্তু যোগ-বিয়োগ-গুণ-ভাগে ছোট ভুল = আংশিক নম্বর।
৩. ${
        policy.carryForwardCredit
          ? 'ধারাবাহিক ভুল: আগের অংশের ভুল মান ধরে পরের অংশের পদ্ধতি ঠিক থাকলে পরের অংশে পদ্ধতির নম্বর অবশ্যই দেবে।'
          : 'প্রতিটি অংশ স্বাধীনভাবে মূল্যায়ন করবে।'
      }
৪. শুধু উত্তর লেখা, কোনো ধাপ নেই: ${answerOnlyText}
৫. একক নীতি: ${unitPolicyText}
৬. যা পড়া যায় না বা অস্পষ্ট, তা অনুমান করে নম্বর দেবে না। সেই অংশের verdict অবশ্যই "unreadable" দেবে, proposedMarks = 0 দেবে, এবং bengaliComment-এ "পড়া যায়নি – শিক্ষক দেখো" লিখবে।
৭. proposedMarks কখনোই ওই প্রশ্নের maxMarks-এর বেশি দেবে না (০ থেকে maxMarks-এর মধ্যে)।
৮. প্রতিটি খাতার জন্য বাংলা মন্তব্য শিশুবান্ধব, সংক্ষিপ্ত (১–২ লাইন) ও উৎসাহমূলক হবে (যেমন: "পদ্ধতি ঠিক আছে, শুধু গুণে ছোট ভুল হয়েছে")।
৯. প্রতিটি annotations বক্স [ymin, xmin, ymax, xmax] অবশ্যই ০–১০০০ স্কেলে সঠিক ছবির অংশ নির্দেশ করবে এবং অবশ্যই ঐ পৃষ্ঠার মধ্যে থাকবে।

শিক্ষকের স্থায়ী নির্দেশনা ভান্ডার (প্রযোজ্য হলে অবশ্যই অনুসরণ করবে):
${rulesBlock}

সংশ্লিষ্ট প্রশ্নপত্র ও সমাধান:
${JSON.stringify(questions, null, 2)}
`;

      parts.push({ text: promptText });

      const ai = getAiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            systemInstruction:
              'তুমি পঞ্চম শ্রেণির গণিত খাতার পরীক্ষক। কেবল প্রদত্ত ছবির দৃশ্যমান লেখার ভিত্তিতে নির্ভুল JSON উত্তর দাও। অস্পষ্ট লেখা অনুমান করবে না।',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedPageMappings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      pageNumber: { type: Type.INTEGER },
                      detectedRefs: { type: Type.ARRAY, items: { type: Type.STRING } },
                      needsTeacherConfirmation: { type: Type.BOOLEAN },
                      note: { type: Type.STRING },
                    },
                    required: ['pageNumber', 'detectedRefs', 'needsTeacherConfirmation', 'note'],
                  },
                },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      pageNumber: { type: Type.INTEGER },
                      questionRef: { type: Type.STRING },
                      detectedText: { type: Type.STRING },
                      verdict: { type: Type.STRING },
                      proposedMarks: { type: Type.NUMBER },
                      maxMarks: { type: Type.NUMBER },
                      bengaliComment: { type: Type.STRING },
                      confidence: { type: Type.NUMBER },
                      carryForwardApplied: { type: Type.BOOLEAN },
                      annotations: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            pageNumber: { type: Type.INTEGER },
                            type: { type: Type.STRING },
                            box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                            text: { type: Type.STRING },
                          },
                          required: ['pageNumber', 'type', 'box_2d', 'text'],
                        },
                      },
                    },
                    required: [
                      'pageNumber',
                      'questionRef',
                      'detectedText',
                      'verdict',
                      'proposedMarks',
                      'maxMarks',
                      'bengaliComment',
                      'confidence',
                      'annotations',
                    ],
                  },
                },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['detectedPageMappings', 'items', 'strengths', 'improvements'],
            },
          },
        })
      );

      const rawJson = JSON.parse((response.text ?? '{}').trim()) as {
        detectedPageMappings?: Array<{
          pageNumber: number;
          detectedRefs: string[];
          needsTeacherConfirmation: boolean;
          note: string;
        }>;
        items?: Array<Record<string, unknown>>;
        strengths?: string[];
        improvements?: string[];
      };

      const questionMap = new Map<string, IncomingQuestionContext>();
      questions.forEach((q) => questionMap.set(q.questionRef, q));

      const outOfBoundsWarnings: string[] = [];
      const sanitizedItems = (rawJson.items || []).map((rawItem, idx) => {
        const qRef = String(rawItem.questionRef || questions[idx]?.questionRef || `Q${idx + 1}`);
        const ctx = questionMap.get(qRef) || questions[idx];
        const maxMarks = ctx ? ctx.maxMarks : Math.max(1, Number(rawItem.maxMarks) || 1);
        const pageNumber = Number(rawItem.pageNumber) || pages[0].pageNumber;

        const rawVerdict = String(rawItem.verdict || 'partial').toLowerCase();
        const verdict: 'correct' | 'partial' | 'wrong' | 'unreadable' =
          rawVerdict === 'correct' ||
          rawVerdict === 'partial' ||
          rawVerdict === 'wrong' ||
          rawVerdict === 'unreadable'
            ? rawVerdict
            : 'partial';

        const confidenceRaw = Number(rawItem.confidence);
        const confidence = Number.isFinite(confidenceRaw)
          ? Math.max(0, Math.min(1, Number(confidenceRaw.toFixed(2))))
          : 0.5;

        const isUnreadable = verdict === 'unreadable';
        const proposedMarks = clampMarks(rawItem.proposedMarks, maxMarks, isUnreadable);
        const needsTeacherReview = isUnreadable || confidence < 0.7;

        const annotations = sanitizeAnnotations(
          rawItem.annotations,
          qRef,
          pageNumber,
          outOfBoundsWarnings
        );

        return {
          itemId: `item_${qRef}_${idx}`,
          pageNumber,
          questionRef: qRef,
          questionId: ctx?.questionId || qRef,
          subLabel: ctx?.subLabel || '',
          chapterId: ctx?.chapterId || 1,
          chapterName: ctx?.chapterName || '',
          questionTypeCategory: ctx?.questionTypeCategory || 'numeric',
          detectedText: String(rawItem.detectedText || ''),
          aiVerdict: verdict,
          aiProposedMarks: proposedMarks,
          maxMarks,
          bengaliComment: isUnreadable
            ? 'পড়া যায়নি – শিক্ষক দেখো'
            : String(rawItem.bengaliComment || ''),
          confidence,
          carryForwardApplied: Boolean(rawItem.carryForwardApplied),
          needsTeacherReview,
          teacherStatus: 'ai_proposed' as const,
          annotations,
        };
      });

      const totalMaxMarks = sanitizedItems.reduce((sum, it) => sum + it.maxMarks, 0);
      const totalProposedMarks = Number(
        sanitizedItems
          .reduce((sum, it) => sum + (typeof it.aiProposedMarks === 'number' ? it.aiProposedMarks : 0), 0)
          .toFixed(2)
      );

      res.json({
        detectedPageMappings: rawJson.detectedPageMappings || [],
        items: sanitizedItems,
        totalProposedMarks,
        totalMaxMarks,
        strengths: (rawJson.strengths || []).slice(0, 3),
        improvements: (rawJson.improvements || []).slice(0, 3),
        outOfBoundsWarnings,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/reevaluate-notebook', requireTeacher, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { pages, questions, gradingPolicy, instructionRules, overriddenItems, currentItems } =
        req.body as {
          pages?: IncomingPageInput[];
          questions?: IncomingQuestionContext[];
          gradingPolicy?: IncomingPolicy;
          instructionRules?: IncomingRule[];
          overriddenItems?: Array<{
            itemId: string;
            questionRef: string;
            pageNumber: number;
            teacherVerdict: string;
            teacherMarks: number | null;
            maxMarks: number;
            teacherNote: string;
          }>;
          currentItems?: Array<{
            itemId: string;
            questionRef: string;
            pageNumber: number;
            maxMarks: number;
            currentVerdict: string;
            currentMarks: number | null;
          }>;
        };

      if (!Array.isArray(pages) || pages.length === 0 || !Array.isArray(overriddenItems)) {
        res.status(400).json({ error: 'পুনর্মূল্যায়নের জন্য প্রয়োজনীয় তথ্য পাওয়া যায়নি।' });
        return;
      }

      const relevantPages = new Set(overriddenItems.map((o) => o.pageNumber));
      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      for (const p of pages) {
        if (relevantPages.size > 0 && !relevantPages.has(p.pageNumber)) continue;
        const parsed = parseDataUrl(p.imageDataUrl || '');
        if (parsed) {
          parts.push({ text: `সংশ্লিষ্ট পৃষ্ঠা ${p.pageNumber}` });
          parts.push({ inlineData: parsed });
        }
      }

      const promptText = `
শিক্ষক এই আইটেমগুলোতে তোমার মূল্যায়ন ভুল বলেছেন:
${JSON.stringify(overriddenItems, null, 2)}

শিক্ষকের সিদ্ধান্ত চূড়ান্ত।
নির্দেশনা:
১. সেই অনুযায়ী ওই প্রশ্নগুলোর মন্তব্য শিক্ষকের সিদ্ধান্তের সাথে মিলিয়ে নতুন করে দাও (কখনোই শিক্ষকের সিদ্ধান্তের বিরুদ্ধে তর্ক করবে না; নম্বর শিক্ষকের দেওয়া নম্বরের সমান রাখবে)।
২. ধারাবাহিক ভুলের নিয়ম অনুযায়ী, এই সংশোধনের ফলে একই সৃজনশীল প্রশ্নের পরবর্তী কোনো অংশের (যেমন ক বদলানোয় খ বা গ-এর) নম্বর বা মন্তব্য বদলালে সেই পরবর্তী আইটেমের নতুন নম্বর ও মন্তব্য দাও।
৩. কিন্তু যদি এই সংশোধনের ফলে অন্য কোনো আইটেমে অসংগতি দেখা যায়, তাহলে তা আলাদাভাবে inconsistencyNotes তালিকায় জানাও।

বর্তমান সব আইটেম: ${JSON.stringify(currentItems || [], null, 2)}
প্রশ্ন ও সমাধান: ${JSON.stringify(questions || [], null, 2)}
মূল্যায়ন-নীতি: ${JSON.stringify(gradingPolicy || {})}
স্থায়ী নিয়ম: ${JSON.stringify(instructionRules || [])}
`;

      parts.push({ text: promptText });

      const ai = getAiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            systemInstruction:
              'শিক্ষকের সিদ্ধান্ত চূড়ান্ত। তর্ক করবে না। কেবল শিক্ষকের সংশোধন অনুযায়ী মন্তব্য, প্রযোজ্য ক্ষেত্রে পরবর্তী অংশের ধারাবাহিক নম্বর এবং অসংগতি থাকলে তা JSON আকারে জানাও।',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                updatedItems: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      itemId: { type: Type.STRING },
                      questionRef: { type: Type.STRING },
                      updatedVerdict: { type: Type.STRING },
                      updatedMarks: { type: Type.NUMBER },
                      updatedComment: { type: Type.STRING },
                      changedReason: { type: Type.STRING },
                    },
                    required: ['itemId', 'questionRef', 'updatedVerdict', 'updatedMarks', 'updatedComment'],
                  },
                },
                inconsistencyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['updatedItems', 'inconsistencyNotes'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        updatedItems?: Array<Record<string, unknown>>;
        inconsistencyNotes?: string[];
      };

      const itemMaxMap = new Map<string, number>();
      (currentItems || []).forEach((ci) => itemMaxMap.set(ci.itemId, ci.maxMarks));

      const overrideMap = new Map(overriddenItems.map((o) => [o.itemId, o]));

      const updatedItems = (parsed.updatedItems || []).map((u) => {
        const itemId = String(u.itemId || '');
        const maxM = itemMaxMap.get(itemId) || 10;
        const ov = overrideMap.get(itemId);
        // Teacher's own overridden item strictly retains teacher's marks & verdict
        const finalMarks = ov
          ? ov.teacherMarks
          : clampMarks(u.updatedMarks, maxM, String(u.updatedVerdict) === 'unreadable');
        const finalVerdict = ov ? ov.teacherVerdict : String(u.updatedVerdict || 'partial');

        return {
          itemId,
          questionRef: String(u.questionRef || ''),
          updatedVerdict: finalVerdict,
          updatedMarks: finalMarks,
          updatedComment: String(u.updatedComment || ''),
          changedReason: String(u.changedReason || ''),
        };
      });

      res.json({
        updatedItems,
        inconsistencyNotes: parsed.inconsistencyNotes || [],
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/ai/generate-messages', requireTeacher, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        verifiedItems,
        totalFinalMarks,
        totalMaxMarks,
        aiCorrectCount,
        teacherOverriddenCount,
        uncertainOrUnreadableRefs,
        recipientType,
        customInstruction,
      } = req.body as {
        verifiedItems?: Array<{
          questionRef: string;
          chapterName: string;
          finalVerdict: string;
          finalMarks: number;
          maxMarks: number;
          teacherNote?: string;
          bengaliComment?: string;
        }>;
        totalFinalMarks?: number;
        totalMaxMarks?: number;
        aiCorrectCount?: number;
        teacherOverriddenCount?: number;
        uncertainOrUnreadableRefs?: string[];
        recipientType?: 'guardian' | 'self';
        customInstruction?: string;
      };

      if (!Array.isArray(verifiedItems) || verifiedItems.length === 0) {
        res.status(400).json({ error: 'যাচাইকৃত আইটেম পাওয়া যায়নি।' });
        return;
      }

      const recipientLabel =
        recipientType === 'self'
          ? 'মোবাইল নম্বরটি শিক্ষার্থীর নিজের — তাই (গ) বার্তাটি শিক্ষার্থীকে সরাসরি ভদ্র ও স্নেহশীলভাবে সম্বোধন করবে।'
          : 'মোবাইল নম্বরটি অভিভাবকের — তাই (গ) বার্তাটি অভিভাবককে সম্মানজনক ও ভদ্রভাবে সম্বোধন করবে।';

      const promptText = `
নিচে শুধুমাত্র শিক্ষকের যাচাই করা চূড়ান্ত নম্বর ও ভুল আইটেমের তালিকা দেওয়া হলো। কোনো অযাচাইকৃত AI রায় বা অন্য শিক্ষার্থীর তুলনা আনবে না। শিক্ষার্থীর নাম, মোবাইল বা স্কুল উল্লেখ করবে না।

চূড়ান্ত মোট নম্বর: ${totalFinalMarks} / ${totalMaxMarks}
AI যাচাই পরিসংখ্যান: AI ঠিক ছিল ${aiCorrectCount ?? 0}টি আইটেমে, শিক্ষক বদলেছেন ${teacherOverriddenCount ?? 0}টি আইটেমে।
অনিশ্চিত/পড়া যায়নি আইটেম: ${(uncertainOrUnreadableRefs || []).join(', ') || 'নেই'}
সম্বোধন নীতি: ${recipientLabel}
${customInstruction?.trim() ? `শিক্ষকের বিশেষ নির্দেশনা: ${customInstruction.trim()}` : ''}

যাচাইকৃত প্রশ্নভিত্তিক ফলাফল:
${JSON.stringify(verifiedItems, null, 2)}

ঠিক তিনটি আলাদা বাংলা লেখা তৈরি করো:
১. teacherSummary (শিক্ষকের জন্য সারাংশ): মোট নম্বর, কতটি আইটেম AI ঠিক করেছিল ও কতটি শিক্ষক বদলেছেন, কোনো আইটেম এখনও অনিশ্চিত বা সন্দেহজনক পঠন থাকলে তার স্পষ্ট নোট।
২. studentFeedback (শিক্ষার্থীর জন্য মন্তব্য): পঞ্চম শ্রেণির শিশুর উপযোগী, উৎসাহমূলক ও সম্মানজনক বাংলায়। প্রথমে ১টি ভালো দিক, তারপর মোটা দাগে সর্বোচ্চ ৫টি উন্নতির পয়েন্ট (প্রতিটিতে অধ্যায়ের নাম, কোন প্রশ্নে কী ভুল হয়েছে সংক্ষেপে, কী করলে শুধরে যাবে), এবং শেষে কোন প্রশ্নগুলো ভুল-সংশোধন মোডে আবার অনুশীলন করবে তার উল্লেখ।
৩. guardianMessage (অভিভাবক/প্রাপকের জন্য বার্তা): সংক্ষিপ্ত, ভদ্র, দোষারোপহীন। মোট নম্বর, সর্বোচ্চ ৩টি উন্নতির জায়গা, বাসায় কীভাবে সাহায্য করা যায় (যেমন: রোজ ১০টি গুণ-ভাগের অঙ্ক), ও শিক্ষকের সাথে যোগাযোগের সুযোগ। শিশুকে নিয়ে কোনো নেতিবাচক তুলনা বা লজ্জা দেওয়া যাবে না।
`;

      const ai = getAiClient();
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: promptText,
          config: {
            systemInstruction:
              'তুমি বাংলাদেশের পঞ্চম শ্রেণির শিক্ষার্থীর গণিত শিক্ষকের সহকারী। কেবল শিক্ষকের যাচাইকৃত তথ্যের ওপর ভিত্তি করে তিনটি আলাদা, সহানুভূতিশীল ও সুস্পষ্ট বাংলা বার্তা তৈরি করো।',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                teacherSummary: { type: Type.STRING },
                studentFeedback: { type: Type.STRING },
                guardianMessage: { type: Type.STRING },
              },
              required: ['teacherSummary', 'studentFeedback', 'guardianMessage'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        teacherSummary?: string;
        studentFeedback?: string;
        guardianMessage?: string;
      };

      res.json({
        teacherSummary: String(parsed.teacherSummary || ''),
        studentFeedback: String(parsed.studentFeedback || ''),
        guardianMessage: String(parsed.guardianMessage || ''),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ASR Academy server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
