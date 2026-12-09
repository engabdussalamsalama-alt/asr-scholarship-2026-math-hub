import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'অপ্রত্যাশিত একটি ত্রুটি হয়েছে।' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4 text-center">
            <h1 className="text-xl font-bold text-rose-600 dark:text-rose-400">
              দুঃখিত, একটি সমস্যা হয়েছে
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              অ্যাপটি চালাতে গিয়ে একটি অপ্রত্যাশিত ত্রুটি দেখা দিয়েছে। পেজটি রিলোড করলে সমস্যা সমাধান হতে পারে।
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tap-target w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-5 py-3 transition-colors"
            >
              পুনরায় চালু করুন
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
