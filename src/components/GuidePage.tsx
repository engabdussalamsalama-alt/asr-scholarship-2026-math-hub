import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { ASR_LOGO_PATH } from '../config/appConfig';

interface GuidePageProps {
  onBack: () => void;
}

const GUIDE_STEPS = [
  {
    num: '১',
    title: 'পাবলিক লিংক খোলা',
    gradient: 'from-rose-600 to-pink-700',
    details:
      'এ এস আর একাডেমির শেয়ার করা লিংকটি তোমার বা অভিভাবকের মোবাইল, ট্যাবলেট, ল্যাপটপ বা টিভির ব্রাউজারে খোলো।',
  },
  {
    num: '২',
    title: 'সহজ নিবন্ধন ও লগইন',
    gradient: 'from-orange-600 to-amber-700',
    details:
      'তোমার নাম, ১১ ডিজিটের মোবাইল নম্বর (ভুল এড়াতে দুইবার), ৪ থেকে ৬ সংখ্যার একটি পিন এবং অভিভাবকের সম্মতি দিয়ে প্রবেশ করো। অন্য ডিভাইসে মোবাইল ও পিন দিয়ে ফিরে আসতে পারবে।',
  },
  {
    num: '৩',
    title: 'পছন্দমতো পরীক্ষা বাছা',
    gradient: 'from-emerald-600 to-teal-700',
    details:
      'হোম স্ক্রিন থেকে ১৪০ প্রশ্নের ফুল মক টেস্ট, আলাদা বিভাগ (MCQ/শূন্যস্থান/সংক্ষিপ্ত/সৃজনশীল) অথবা ১০টি অধ্যায়ের যেকোনো একটি অধ্যায় বেছে নাও।',
  },
  {
    num: '৪',
    title: 'মনোযোগ দিয়ে উত্তর দেওয়া',
    gradient: 'from-sky-600 to-blue-700',
    details:
      'প্রশ্ন-নেভিগেশন গ্রিডে সবুজ মানে উত্তর দেওয়া হয়েছে, কমলা মানে "পরে দেখব", আর ধূসর মানে বাকি আছে। পেজ রিফ্রেশ হলেও উত্তর ও টাইমার হারাবে না!',
  },
  {
    num: '৫',
    title: 'জমা দেওয়া ও স্ব-মূল্যায়ন',
    gradient: 'from-indigo-600 to-violet-700',
    details:
      'জমা দেওয়ার পর MCQ ও শূন্যস্থান স্বয়ংক্রিয়ভাবে নম্বর পাবে। সংক্ষিপ্ত ও সৃজনশীল (ক, খ, গ) প্রশ্নের ধাপে ধাপে সমাধান দেখে নিজে নম্বর মিলিয়ে নাও।',
  },
  {
    num: '৬',
    title: 'খাতা জমা দাও',
    gradient: 'from-cyan-600 to-teal-700',
    details:
      'হাতে লেখা উত্তরের ছবি তুলে জমা দিলে শিক্ষক নম্বর ও মন্তব্য দেবেন।',
  },
  {
    num: '৭',
    title: 'রেজাল্ট বিশ্লেষণ ও ভুল সংশোধন',
    gradient: 'from-purple-600 to-fuchsia-700',
    details:
      'দুর্বল অধ্যায় জেনে নাও, ৭ দিনের রুটিন অনুসরণ করো এবং "ভুল-সংশোধন" মোডে ভুল প্রশ্নগুলো ঠিক করে আয়ত্ত তালিকায় নিয়ে আসো। শেষে ষষ্ঠ শ্রেণির জন্য এ এস আর একাডেমির গ্রুপে যুক্ত হয়ে পরবর্তী ক্লাসের প্রস্তুতি শুরু করো।',
  },
];

export const GuidePage: React.FC<GuidePageProps> = ({ onBack }) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="tap-target inline-flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200 hover:underline"
      >
        <ArrowRight className="w-4 h-4 rotate-180" />
        হোমে ফিরে যান
      </button>

      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-4">
        <div className="flex items-center gap-4">
          <img
            src={ASR_LOGO_PATH}
            alt="এ এস আর একাডেমি"
            className="w-14 h-14 rounded-2xl object-contain bg-slate-50 dark:bg-slate-800 p-1"
            referrerPolicy="no-referrer"
          />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
              কীভাবে ব্যবহার করবে?
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              পঞ্চম শ্রেণির শিক্ষার্থীদের জন্য ৭টি সহজ ধাপে নির্দেশিকা
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {GUIDE_STEPS.map((st) => (
            <div
              key={st.num}
              className={`rounded-2xl p-5 text-white bg-gradient-to-br ${st.gradient} shadow-sm space-y-2`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold bg-black/20 rounded-lg px-2.5 py-1">
                  ধাপ {st.num}
                </span>
                <CheckCircle2 className="w-5 h-5 text-white/90" />
              </div>
              <h2 className="text-lg font-bold">{st.title}</h2>
              <p className="text-base text-white/95 leading-relaxed">{st.details}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 sm:p-5 text-base text-slate-800 dark:text-slate-200">
          <strong>বিশেষ আমন্ত্রণ:</strong> বৃত্তি পরীক্ষার পর ষষ্ঠ শ্রেণিতেও এ এস আর একাডেমির সঙ্গে যুক্ত থাকতে রেজাল্ট পেজ থেকে ষষ্ঠ শ্রেণির WhatsApp ও Facebook গ্রুপে যোগ দিতে পারবে।
        </div>
      </div>
    </div>
  );
};
