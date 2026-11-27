import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Trash2,
  Play,
  AlertCircle,
  BookOpen,
  Clock,
  Flame,
  TrendingUp,
  Award,
  Sparkles,
  Brain,
} from 'lucide-react';
import type {
  Mistake,
  Subject,
  UILanguage,
  MistakeRecallGrade,
  ActiveExamSession,
  GeneratedQuestion,
} from '../types';
import {
  evaluateMistakeSrs,
  markMistakeMastered,
  deleteMistake,
} from '../lib/firebase';
import {
  getEffectiveMistakeMetrics,
  getMasteryBadgeMeta,
  formatSrsDueLabel,
} from '../lib/colors';
import { formatDateTime, formatQuestionType } from '../lib/i18n';

interface Props {
  lang: UILanguage;
  mistakes: Mistake[];
  subjects: Subject[];
  onLaunchRevisionExam: (session: ActiveExamSession) => void;
}

type MistakeFilterTab = 'due_now' | 'needs_review' | 'mastered' | 'all';

export function MistakeBankView({
  lang,
  mistakes,
  subjects,
  onLaunchRevisionExam,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<MistakeFilterTab>('needs_review');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [practicePicks, setPracticePicks] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const nowMs = Date.now();
  const enriched = mistakes.map((m) => ({
    mistake: m,
    metrics: getEffectiveMistakeMetrics(m, nowMs),
  }));

  const dueNowCount = enriched.filter((item) => item.metrics.isDueNow).length;
  const needsReviewCount = enriched.filter(
    (item) => item.mistake.status === 'needs_review',
  ).length;
  const masteredCount = enriched.filter(
    (item) => item.mistake.status === 'mastered',
  ).length;

  const avgMastery =
    enriched.length > 0
      ? Math.round(
          enriched.reduce((sum, item) => sum + item.metrics.masteryScore, 0) /
            enriched.length,
        )
      : 0;

  const avgRetention =
    enriched.length > 0
      ? Math.round(
          enriched.reduce((sum, item) => sum + item.metrics.retentionScore, 0) /
            enriched.length,
        )
      : 0;

  const filtered = enriched
    .filter(({ mistake, metrics }) => {
      if (statusFilter === 'due_now' && !metrics.isDueNow) return false;
      if (statusFilter === 'needs_review' && mistake.status !== 'needs_review') return false;
      if (statusFilter === 'mastered' && mistake.status !== 'mastered') return false;
      if (subjectFilter !== 'all' && mistake.subjectId !== subjectFilter) return false;
      return true;
    })
    .sort((a, b) => {
      // Surface due items and lowest mastery first for efficient revision
      if (a.metrics.isDueNow !== b.metrics.isDueNow) {
        return a.metrics.isDueNow ? -1 : 1;
      }
      if (a.metrics.masteryScore !== b.metrics.masteryScore) {
        return a.metrics.masteryScore - b.metrics.masteryScore;
      }
      return a.metrics.retentionScore - b.metrics.retentionScore;
    });

  // Launch a timed revision exam for a specific subject's saved mistakes
  const canLaunchRevision =
    subjectFilter !== 'all' &&
    filtered.length > 0 &&
    subjects.some((s) => s.id === subjectFilter);

  const handleStartSubjectRevision = () => {
    const sub = subjects.find((s) => s.id === subjectFilter);
    if (!sub || filtered.length === 0) return;

    const batch = filtered.slice(0, 15).map((item) => item.mistake);
    const questions: GeneratedQuestion[] = batch.map((m, idx) => ({
      id: `rev_${idx + 1}`,
      questionType: m.questionType,
      chapterLabel: m.chapterLabel || sub.name,
      questionText: m.questionText,
      options: m.options || [],
      correctAnswer: m.correctAnswer,
      rubric: '',
      explanation: m.explanation,
      maxMarks: m.questionType === 'written' ? 5 : m.questionType === 'short_answer' ? 2 : 1,
    }));

    const uniqueLabels = Array.from(
      new Set(batch.map((m) => m.chapterLabel).filter(Boolean)),
    );

    onLaunchRevisionExam({
      subjectId: sub.id,
      subjectName: `${sub.name} (${lang === 'bn' ? 'ভুল রিভিশন' : 'Mistake Revision'})`,
      chapterIds: [sub.id],
      chapterLabels: uniqueLabels.length > 0 ? uniqueLabels : [sub.name],
      examType: 'quiz',
      difficulty: 'medium',
      language: lang === 'bn' ? 'bn' : 'en',
      allocatedSeconds: Math.max(300, batch.length * 90),
      questions,
    });
  };

  const handleSrsGrade = async (mistake: Mistake, grade: MistakeRecallGrade) => {
    setBusyId(mistake.id);
    try {
      await evaluateMistakeSrs(mistake, grade);
      setRevealedIds((prev) => ({ ...prev, [mistake.id]: true }));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkMastered = async (mistake: Mistake) => {
    setBusyId(mistake.id);
    try {
      await markMistakeMastered(mistake);
    } finally {
      setBusyId(null);
    }
  };

  const renderBadgeIcon = (tier: 'weak' | 'practicing' | 'almost' | 'mastered') => {
    if (tier === 'mastered') return <Award className="w-3.5 h-3.5 shrink-0" />;
    if (tier === 'almost') return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
    if (tier === 'practicing') return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
    return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {lang === 'bn'
              ? 'ভুল রিভিউ, আয়ত্তের মাত্রা ও এসআরএস ট্র্যাকার'
              : 'Mistake Review & Spaced Repetition Mastery'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'প্রতিটি ভুল প্রশ্নের আয়ত্তের মাত্রা (প্রোগ্রেস বার ও কালার-কোডেড ব্যাজ) এবং সময়ের সাথে স্মৃতি ধারণের স্পেসড রিপিটেশন মেট্রিক পর্যবেক্ষণ করুন।'
              : 'Track per-item mastery with progress bars, color-coded badges, and time-based SM-2 spaced repetition memory retention metrics.'}
          </p>
        </div>
      </div>

      {/* Spaced Repetition Mastery Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">
              {lang === 'bn' ? 'গড় আয়ত্তের মাত্রা' : 'Average Mastery'}
            </span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {avgMastery}%
          </p>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                avgMastery >= 75
                  ? 'bg-emerald-600'
                  : avgMastery >= 45
                    ? 'bg-blue-600'
                    : 'bg-amber-500'
              }`}
              style={{ width: `${avgMastery}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">
              {lang === 'bn' ? 'সময়ের সাথে স্মৃতি ধারণ' : 'Live SRS Retention'}
            </span>
            <Brain className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {avgRetention}%
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'ইবিংহাউস ফরগেটিং কার্ভ অনুযায়ী'
              : 'Based on Ebbinghaus decay curve'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">
              {lang === 'bn' ? 'এখনই রিভিউ প্রয়োজন' : 'SRS Due Now'}
            </span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {dueNowCount}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? `মোট বাকি ${needsReviewCount}টি প্রশ্ন`
              : `${needsReviewCount} total pending`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">
              {lang === 'bn' ? 'সম্পূর্ণ আয়ত্ত' : 'Fully Mastered'}
            </span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {masteredCount}
          </p>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? `মোট ${mistakes.length}টির মধ্যে`
              : `Out of ${mistakes.length} recorded`}
          </p>
        </div>
      </div>

      {/* Filter & Revision Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setStatusFilter('due_now')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === 'due_now'
                ? 'bg-white text-rose-700 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn'
              ? `এসআরএস রিভিউ বাকি (${dueNowCount})`
              : `SRS Due (${dueNowCount})`}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('needs_review')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === 'needs_review'
                ? 'bg-white text-slate-900 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn'
              ? `অনুশীলন চলছে (${needsReviewCount})`
              : `In Progress (${needsReviewCount})`}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('mastered')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === 'mastered'
                ? 'bg-white text-emerald-700 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn'
              ? `আয়ত্ত হয়েছে (${masteredCount})`
              : `Mastered (${masteredCount})`}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn' ? `সব (${mistakes.length})` : `All (${mistakes.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter mistakes by subject"
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">
              {lang === 'bn'
                ? 'সব বিষয় (রিভিশন পরীক্ষার জন্য বিষয় বাছুন)'
                : 'All Subjects (pick 1 for revision quiz)'}
            </option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>

          {canLaunchRevision && (
            <button
              type="button"
              onClick={handleStartSubjectRevision}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {lang === 'bn'
                  ? `এই ভুলগুলো নিয়ে রিভিশন পরীক্ষা (${Math.min(filtered.length, 15)})`
                  : `Timed Revision Exam (${Math.min(filtered.length, 15)})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Mistakes List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-base font-semibold text-slate-900">
            {mistakes.length === 0
              ? lang === 'bn'
                ? 'এখনো কোনো ভুল জমা হয়নি'
                : 'No mistakes recorded yet'
              : statusFilter === 'due_now'
                ? lang === 'bn'
                  ? 'এই মুহূর্তে কোনো এসআরএস রিভিউ বকেয়া নেই!'
                  : 'No SRS reviews due right now!'
                : lang === 'bn'
                  ? 'এই ফিল্টারে কোনো ভুল প্রশ্ন নেই'
                  : 'No mistakes match this filter'}
          </p>
          <p className="text-sm text-slate-500">
            {lang === 'bn'
              ? 'পরীক্ষায় কোনো প্রশ্ন ভুল বা আংশিক সঠিক হলে তা স্বয়ংক্রিয়ভাবে এখানে স্থায়ীভাবে যুক্ত হবে।'
              : 'Whenever you miss a question in an exam, it is automatically added here for spaced repetition review.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(({ mistake: m, metrics }) => {
            const isRevealed = Boolean(revealedIds[m.id]);
            const isMastered = m.status === 'mastered';
            const picked = practicePicks[m.id] || '';
            const pickedCorrect =
              picked !== '' &&
              picked.toLowerCase() === m.correctAnswer.toLowerCase();
            const badge = getMasteryBadgeMeta(metrics.masteryScore, m.status, lang);
            const dueLabel = formatSrsDueLabel(metrics.nextReviewAtMs, m.reviewCount, lang);

            return (
              <article
                key={m.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                {/* Header Row: Metadata + Color-Coded Mastery Badge */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{m.subjectName}</span>
                    {m.chapterLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{m.chapterLabel}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatQuestionType(m.questionType, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(m.createdAt?.toMillis(), lang)}</span>
                  </div>

                  {/* Color-Coded Mastery Badge (explicitly requested by user, paired with icon + text) */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {metrics.isDueNow && !isMastered && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'bn' ? 'রিভিউ জরুরি' : 'Due Now'}</span>
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${badge.badgeClasses}`}
                    >
                      {renderBadgeIcon(badge.tier)}
                      <span>{badge.label}</span>
                      <span className="font-mono tabular-nums">· {metrics.masteryScore}%</span>
                    </span>
                  </div>
                </div>

                {/* Mastery Progress Bar + Time-Based Spaced Repetition Metrics */}
                <div className="rounded-lg bg-slate-50 border border-slate-200/90 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      {lang === 'bn' ? 'আয়ত্তের মাত্রা (Mastery Progress)' : 'Mastery Progress'}
                    </span>
                    <span className={`font-mono font-bold tabular-nums ${badge.textClasses}`}>
                      {metrics.masteryScore}% / 100%
                    </span>
                  </div>

                  <div
                    className="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden"
                    role="progressbar"
                    aria-valuenow={metrics.masteryScore}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={lang === 'bn' ? 'আয়ত্তের মাত্রা' : 'Mastery progress'}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${badge.barClasses}`}
                      style={{ width: `${Math.max(4, metrics.masteryScore)}%` }}
                    />
                  </div>

                  {/* Spaced Repetition Metrics Over Time */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 font-mono tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        metrics.retentionScore >= 75
                          ? 'text-emerald-700'
                          : metrics.retentionScore >= 45
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      <Brain className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `স্মৃতি ধারণ: ${metrics.retentionScore}%`
                          : `Retention: ${metrics.retentionScore}%`}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `ব্যবধান: ${metrics.srsIntervalDays} দিন`
                          : `Interval: ${metrics.srsIntervalDays}d`}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span>
                      {lang === 'bn'
                        ? `ইজ ফ্যাক্টর: ${metrics.srsEaseFactor.toFixed(2)}x`
                        : `Ease: ${metrics.srsEaseFactor.toFixed(2)}x`}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span className="inline-flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `স্ট্রিক: ${metrics.srsStreak} · রিভিউ: ${m.reviewCount}`
                          : `Streak: ${metrics.srsStreak} · Reviews: ${m.reviewCount}`}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <span className="font-sans font-medium text-slate-700">
                      {dueLabel}
                    </span>
                  </div>
                </div>

                {/* Question Prompt */}
                <h2 className="text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                  {m.questionText}
                </h2>

                {/* Quick Interactive Re-Practice for MCQ / True-False */}
                {m.options && m.options.length > 0 && !isMastered && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {m.options.map((opt) => {
                      const isThis = picked === opt;
                      const showResult = picked !== '';
                      const isRightOpt =
                        opt.toLowerCase() === m.correctAnswer.toLowerCase();

                      let style =
                        'bg-white border-slate-200 text-slate-800 hover:bg-slate-50';
                      if (showResult && isRightOpt) {
                        style = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-medium';
                      } else if (showResult && isThis && !isRightOpt) {
                        style = 'bg-red-50 border-red-300 text-red-900';
                      }

                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setPracticePicks((prev) => ({ ...prev, [m.id]: opt }));
                            setRevealedIds((prev) => ({ ...prev, [m.id]: true }));
                          }}
                          className={`px-3.5 py-2.5 text-left text-sm rounded-lg border transition-colors cursor-pointer ${style}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                {picked && (
                  <p
                    className={`text-xs font-semibold ${
                      pickedCorrect ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {pickedCorrect
                      ? lang === 'bn'
                        ? 'সঠিক! নিচের এসআরএস বাটন থেকে "ভালো" বা "সহজ" বেছে নিয়ে আয়ত্তের মাত্রা হালনাগাদ করুন।'
                        : 'Correct! Select "Good" or "Easy" below to advance your SRS mastery.'
                      : lang === 'bn'
                        ? 'আবার ভুল হয়েছে—সঠিক উত্তর দেখে "ভুলে গেছি" বা "কঠিন" নির্বাচন করুন যাতে দ্রুত রিভিশনে ফিরে আসে।'
                        : 'Not quite — review the explanation and grade "Again" or "Hard" to reinforce recall soon.'}
                  </p>
                )}

                {/* Collapsible Answer & Explanation */}
                {isRevealed && (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div className="bg-red-50/50 border border-red-200/80 rounded-lg p-4">
                        <p className="text-xs font-medium text-red-800 mb-1">
                          {lang === 'bn' ? 'পরীক্ষায় আপনার পূর্ববর্তী উত্তর' : 'Your Previous Answer'}
                        </p>
                        <p className="text-slate-900 whitespace-pre-line">
                          {m.userAnswer ||
                            (lang === 'bn' ? 'কোনো উত্তর দেওয়া হয়নি' : 'Not answered')}
                        </p>
                      </div>
                      <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-lg p-4">
                        <p className="text-xs font-medium text-emerald-800 mb-1">
                          {lang === 'bn' ? 'সঠিক / আদর্শ উত্তর' : 'Correct / Model Answer'}
                        </p>
                        <p className="text-slate-900 whitespace-pre-line">
                          {m.correctAnswer}
                        </p>
                      </div>
                    </div>
                    {m.explanation && (
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        <span className="font-semibold text-slate-900 mr-1.5">
                          {lang === 'bn' ? 'ব্যাখ্যা:' : 'Explanation:'}
                        </span>
                        {m.explanation}
                      </p>
                    )}
                  </div>
                )}

                {/* SM-2 Spaced Repetition Recall Evaluation & Action Bar */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedIds((prev) => ({ ...prev, [m.id]: !isRevealed }))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    {isRevealed ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'উত্তর লুকান' : 'Hide Answer'}</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'bn' ? 'সঠিক উত্তর ও ব্যাখ্যা দেখুন' : 'Show Answer & Explanation'}
                        </span>
                      </>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-500 mr-1 hidden sm:inline">
                      {lang === 'bn' ? 'স্মরণ মূল্যায়ন (SRS):' : 'Rate Recall (SRS):'}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleSrsGrade(m, 'again')}
                      className="px-2.5 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                    >
                      {lang === 'bn' ? 'ভুলে গেছি' : 'Again'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleSrsGrade(m, 'hard')}
                      className="px-2.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                    >
                      {lang === 'bn' ? 'কঠিন' : 'Hard'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleSrsGrade(m, 'good')}
                      className="px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                    >
                      {lang === 'bn' ? 'ভালো' : 'Good'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void handleSrsGrade(m, 'easy')}
                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                    >
                      {lang === 'bn' ? 'সহজ' : 'Easy'}
                    </button>

                    {!isMastered && (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void handleMarkMastered(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer ml-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'আয়ত্ত' : 'Master'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void deleteMistake(m.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer ml-0.5"
                      aria-label="Delete mistake"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
