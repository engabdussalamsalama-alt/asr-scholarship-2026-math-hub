import React from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { ASR_LOGO_PATH } from '../config/appConfig';

interface PrivacyPageProps {
  onBack: () => void;
}

export const PrivacyPage: React.FC<PrivacyPageProps> = ({ onBack }) => {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="tap-target inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:underline whitespace-nowrap shrink-0"
      >
        <ArrowRight className="w-4 h-4 rotate-180" />
        ফিরে যান
      </button>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="flex items-center gap-4">
          <img
            src={ASR_LOGO_PATH}
            alt="এ এস আর একাডেমি লোগো"
            className="w-14 h-14 rounded-xl object-contain bg-slate-50 dark:bg-slate-800 p-1"
            referrerPolicy="no-referrer"
          />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              গোপনীয়তা নীতি ও অভিভাবক সম্মতি
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              এ এস আর একাডেমি (ASR Academy) · প্রাথমিক বৃত্তি পরীক্ষা ২০২৬
            </p>
          </div>
        </div>

        <div className="space-y-4 text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p>
              <strong>তথ্য সংগ্রহের উদ্দেশ্য:</strong> শিক্ষার্থীর নাম, মোবাইল নম্বর, বিদ্যালয়ের নাম ও জেলা কেবল পরীক্ষার ফলাফল সংরক্ষণ, ভুল সংশোধনের অগ্রগতি বজায় রাখা এবং এ এস আর একাডেমির শিক্ষাবিষয়ক যোগাযোগের জন্য সংগ্রহ করা হয়।
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ১. তথ্য কার কাছে দৃশ্যমান?
            </h2>
            <p>
              শিক্ষার্থীর মোবাইল নম্বর ও ব্যক্তিগত তথ্য অন্য কোনো শিক্ষার্থী বা বাইরের কেউ দেখতে পায় না। শুধুমাত্র অনুমোদিত শিক্ষক (Google Sign-in-এর মাধ্যমে) শিক্ষার্থীর ফলাফল মূল্যায়ন ও নির্দেশনা দেওয়ার জন্য তা দেখতে পারেন।
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ২. অভিভাবকের অনুমতি ও নিয়ন্ত্রণ
            </h2>
            <p>
              পঞ্চম শ্রেণির প্রতিটি শিক্ষার্থী অবশ্যই অভিভাবকের অনুমতি নিয়ে নিবন্ধন করবে। অভিভাবক চাইলে যেকোনো সময় একাডেমির শিক্ষকের সঙ্গে যোগাযোগ করে শিক্ষার্থীর সকল তথ্য মুছে ফেলার অনুরোধ করতে পারবেন।
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ৩. ষষ্ঠ শ্রেণির গ্রুপ ও পিন সুরক্ষা
            </h2>
            <p>
              ষষ্ঠ শ্রেণির গ্রুপে যুক্ত হওয়ার আগ্রহ সম্পূর্ণ ঐচ্ছিক। অন্য ডিভাইস থেকে ফলাফল দেখার জন্য ব্যবহৃত ৪ থেকে ৬ সংখ্যার পিন এনক্রিপ্ট (SHA-256 হ্যাশ) করে সংরক্ষণ করা হয়।
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              ৪. হাতে লেখা খাতা জমা ও AI প্রাথমিক মূল্যায়ন
            </h2>
            <p>
              জমা দেওয়া খাতা প্রাথমিক মূল্যায়নের জন্য AI দিয়ে দেখা হতে পারে এবং শিক্ষক চূড়ান্ত নম্বর দেবেন। AI মূল্যায়নের সময় শিক্ষার্থীর নাম, মোবাইল নম্বর বা বিদ্যালয়ের কোনো ব্যক্তিগত তথ্য AI-কে পাঠানো হয় না; শুধু উত্তরপত্রের ছবি ও সংশ্লিষ্ট প্রশ্ন যাচাই করা হয়।
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
