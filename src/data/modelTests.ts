/**
 * মডেল টেস্ট ডেটাসেট (ধাপ ২-এ সক্রিয় হবে)
 * ধাপ ১-এ মূল ১৪০টি প্রশ্নের ডেটা src/data/questions.ts ফাইলে সংরক্ষিত আছে।
 */
import { AnyQuestion } from '../types';

export interface ModelTestSet {
  id: string;
  title: string;
  published: boolean;
  durationMinutes: number;
  questions: AnyQuestion[];
}

export const MODEL_TESTS: ModelTestSet[] = [];
