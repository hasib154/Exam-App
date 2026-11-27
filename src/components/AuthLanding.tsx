import { useState } from 'react';
import { BookOpen, ArrowRight, Loader2, Globe } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import type { UILanguage } from '../types';

interface Props {
  lang: UILanguage;
  onToggleLang: () => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/academic_study_desk_1795793173447.jpg';

export function AuthLanding({ lang, onToggleLang }: Props) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(
        lang === 'bn'
          ? `লগইন করা যায়নি: ${msg}`
          : `Could not sign in: ${msg}`,
      );
    } finally {
      setSigningIn(false);
    }
  };

  const capabilities =
    lang === 'bn'
      ? [
          {
            idx: '01.',
            title: 'বিষয় ও চ্যাপ্টার কাঠামো',
            desc: 'আপনার ৬–৭টি বিষয় এবং প্রতিটি বিষয়ের অধীনে চ্যাপ্টারের নাম ও কোড সাজিয়ে রাখুন।',
          },
          {
            idx: '02.',
            title: 'পিডিএফ ও নোটস আপলোড',
            desc: 'প্রতিটি চ্যাপ্টারে PDF, ছবি বা নোট আপলোড করুন—সিস্টেম স্বয়ংক্রিয়ভাবে মূল তথ্য সংরক্ষণ করবে।',
          },
          {
            idx: '03.',
            title: 'সময়বদ্ধ ৪ ধরনের পরীক্ষা',
            desc: 'মাল্টিপল চয়েস, ট্রু/ফলস, রিটেন ও মিশ্র কুইজ—নির্দিষ্ট টাইমারসহ তাৎক্ষণিক মূল্যায়ন ও ফিডব্যাক।',
          },
          {
            idx: '04.',
            title: 'স্থায়ী ইতিহাস ও ভুল রিভিউ',
            desc: 'অতীতের সব পরীক্ষার ফলাফল এবং ভুল উত্তর স্থায়ীভাবে জমা থাকবে যেকোনো সময় রিভিউ করার জন্য।',
          },
        ]
      : [
          {
            idx: '01.',
            title: 'Subjects & Chapter Codes',
            desc: 'Organize 6–7+ subjects and add structured chapters with custom names and codes.',
          },
          {
            idx: '02.',
            title: 'PDF & Study Source Uploads',
            desc: 'Attach PDFs, textbook photos, or written notes under each chapter for grounded exam generation.',
          },
          {
            idx: '03.',
            title: 'Timed 4-Mode Exam Engine',
            desc: 'Take MCQ, True/False, Written, and Mixed Quiz exams with a live timer and instant AI feedback.',
          },
          {
            idx: '04.',
            title: 'Permanent History & Mistake Bank',
            desc: 'Every completed exam and missed question is saved permanently so you can revise weak spots.',
          },
        ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Bar Contract: strictly 3 zones */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {lang === 'bn' ? 'প্রস্তুতি' : 'Prostuti'}
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'বৈশিষ্ট্যসমূহ' : 'Capabilities'}
            </a>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>{lang === 'bn' ? 'English' : 'বাংলা'}</span>
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn
                ? lang === 'bn'
                  ? 'লগইন হচ্ছে...'
                  : 'Signing in...'
                : lang === 'bn'
                  ? 'Google লগইন'
                  : 'Sign in with Google'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16">
        {/* Balanced 2-Column Hero Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-blue-700 mb-3">
              {lang === 'bn' ? 'নিয়মিত পরীক্ষার প্রস্তুতি স্টুডিও' : 'Structured Exam Preparation Studio'}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-tight mb-5 [text-wrap:balance]">
              {lang === 'bn'
                ? 'নিজের নোট ও পিডিএফ থেকে নিয়মিত পরীক্ষা দিন, ভুলগুলো স্থায়ীভাবে আয়ত্ত করুন।'
                : 'Turn your chapters and PDFs into timed practice exams with instant feedback.'}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              {lang === 'bn'
                ? 'বিষয় ও চ্যাপ্টার কোড সাজান, পিডিএফ বা সোর্স ম্যাটেরিয়াল আপলোড করুন, এবং সময় নির্ধারণ করে মাল্টিপল চয়েস, ট্রু/ফলস, রিটেন ও কুইজ পরীক্ষায় অংশ নিন। প্রতিটি পরীক্ষার ইতিহাস ও ভুল উত্তর আপনার অ্যাকাউন্টে স্থায়ীভাবে সংরক্ষিত থাকবে।'
                : 'Organize your subjects and chapter codes, upload PDFs or lecture notes, and practice across Multiple Choice, True/False, Written, and Mixed Quiz formats with real-time AI grading and permanent mistake tracking.'}
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <span>
                  {lang === 'bn'
                    ? 'Google অ্যাকাউন্ট দিয়ে শুরু করুন'
                    : 'Continue with Google Account'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleLang}
                className="md:hidden inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>{lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}</span>
              </button>
            </div>

            {error && (
              <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                {error}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="w-full h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt={
                    lang === 'bn'
                      ? 'আলোময় পড়ার টেবিলে নোটবুক ও পাঠ্যবই'
                      : 'Sunlit university study desk with open notebook and textbooks'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-100 to-blue-50 text-slate-700">
                  <BookOpen className="w-10 h-10 text-blue-700 mb-3" />
                  <p className="text-base font-semibold">
                    {lang === 'bn' ? 'প্রস্তুতি · পরীক্ষার স্টুডিও' : 'Prostuti · Exam Studio'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Clean 4-column feature strip below the hero split */}
        <section id="features" className="mt-16 pt-12 border-t border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {capabilities.map((item) => (
              <div key={item.idx} className="space-y-2">
                <span className="font-mono text-sm font-medium text-blue-700 tabular-nums">
                  {item.idx}
                </span>
                <h2 className="text-base font-semibold text-slate-900">{item.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
