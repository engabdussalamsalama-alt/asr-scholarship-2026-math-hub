import React, { useState } from 'react';
import { Check, Copy, LogOut, Menu, Share2, X } from 'lucide-react';
import { ASR_LOGO_PATH } from '../config/appConfig';
import { AppConfig, AppView, StudentProfile } from '../types';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  student: StudentProfile | null;
  teacherEmail: string | null;
  config: AppConfig;
  onLogout: () => void;
}

export const AppHeader: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  student,
  teacherEmail,
  config,
  onLogout,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = config.appUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const navItems: { view: AppView; label: string }[] = [
    { view: 'home', label: 'হোম' },
    { view: 'my_notebooks', label: 'আমার খাতা' },
    { view: 'revision', label: 'ভুল রিভিশন' },
    { view: 'notebook', label: 'নোটবুক' },
    { view: 'guide', label: 'ব্যবহারবিধি' },
  ];

  if (teacherEmail) {
    navItems.push({ view: 'teacher_inbox', label: 'খাতার ইনবক্স' });
    navItems.push({ view: 'teacher_settings', label: 'শিক্ষক প্যানেল' });
  }

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-6">
        {/* Zone 1: Brand Title + Logo (single line) */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 tap-target"
        >
          <img
            src={ASR_LOGO_PATH}
            alt="ASR Academy"
            className="w-9 h-9 rounded-lg object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
          <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            ASR বৃত্তি পরীক্ষা ২০২৬
          </span>
        </button>

        {/* Zone 2: Single-line Nav Links */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-6">
          {navItems.map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => onNavigate(item.view)}
                className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'text-slate-950 dark:text-white border-current'
                    : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-slate-900 dark:hover:text-white'
                }`}
                style={active ? { color: 'var(--accent)' } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action + Mobile Menu Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyLink}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-opacity hover:opacity-95 min-h-[42px]"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            {copied ? 'লিংক কপি হয়েছে' : 'লিংক শেয়ার'}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="মেনু"
            className="md:hidden tap-target p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {navItems.map((item) => (
              <button
                key={item.view}
                type="button"
                onClick={() => {
                  onNavigate(item.view);
                  setMobileMenuOpen(false);
                }}
                className={`tap-target px-4 py-2 rounded-xl text-sm font-semibold ${
                  currentView === item.view
                    ? 'text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                }`}
                style={
                  currentView === item.view
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                    : undefined
                }
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <span>{student ? `শিক্ষার্থী: ${student.name}` : teacherEmail || ''}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'কপি হয়েছে' : 'লিংক কপি'}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" />
                লগআউট
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

interface FooterProps {
  config: AppConfig;
  onNavigate: (view: AppView) => void;
  onTeacherClick: () => void;
  onLogout: () => void;
  isTeacher: boolean;
}

export const AppFooter: React.FC<FooterProps> = ({
  config,
  onNavigate,
  onTeacherClick,
  onLogout,
  isTeacher,
}) => {
  const validFb = config.facebookPages.filter((p) => p.url.trim());
  const validYt = config.youtubeChannels.filter((y) => y.url.trim());

  return (
    <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-12 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <img
            src={ASR_LOGO_PATH}
            alt="এ এস আর একাডেমি"
            className="w-11 h-11 rounded-xl object-contain bg-slate-50 dark:bg-slate-800 p-1"
            referrerPolicy="no-referrer"
          />
          <div>
            <p className="text-base font-bold text-slate-900 dark:text-slate-100">
              এ এস আর একাডেমি
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              ASR বৃত্তি পরীক্ষা ২০২৬ – গণিত লার্নিং হাব
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-slate-300">
          {validFb.map((p, idx) => (
            <a
              key={idx}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline font-medium"
            >
              {p.name}
            </a>
          ))}
          {validYt.map((y, idx) => (
            <a
              key={idx}
              href={y.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline font-medium"
            >
              {y.name}
            </a>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
          >
            গোপনীয়তা নীতি
          </button>
          <button
            type="button"
            onClick={onTeacherClick}
            className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
          >
            {isTeacher ? 'শিক্ষক সেটিংস' : 'শিক্ষক লগইন'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="text-rose-600 dark:text-rose-400 hover:underline font-medium"
          >
            লগআউট
          </button>
        </div>
      </div>
    </footer>
  );
};
