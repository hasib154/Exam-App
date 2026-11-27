import { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  Clock,
  Play,
  Mic,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  TrendingUp,
  RotateCcw,
  BrainCircuit,
} from 'lucide-react';
import type {
  Subject,
  Chapter,
  ExamAttempt,
  Mistake,
  UILanguage,
  SrsQuality,
  ExamType,
} from '../types';
import { recordChapterSrsReview } from '../lib/firebase';
import {
  getColorTheme,
  getSrsDueState,
  formatSrsDueLabel,
} from '../lib/colors';
import { formatExamType, formatShortDate } from '../lib/i18n';

interface Props {
  lang: UILanguage;
  subjects: Subject[];
  chapters: Chapter[];
  attempts: ExamAttempt[];
  mistakes: Mistake[];
  onStartExam: (subjectId: string, chapterId?: string, mode?: ExamType) => void;
  onStartGeminiLiveTest: (subjectId: string, chapterId?: string) => void;
  onGoToSubjects: () => void;
  onGoToMistakes: () => void;
}

export function DashboardView({
  lang,
  subjects,
  chapters,
  attempts,
  mistakes,
  onStartExam,
  onStartGeminiLiveTest,
  onGoToSubjects,
  onGoToMistakes,
}: Props) {
  const [updatingSrsId, setUpdatingSrsId] = useState<string | null>(null);
  const [srsFilter, setSrsFilter] = useState<'due' | 'all'>('due');
  const [selectedSrsSubjectId, setSelectedSrsSubjectId] = useState<string>('all');

  // --- Aggregate Performance Metrics ---
  const totalExams = attempts.length;
  const avgAccuracy =
    totalExams > 0
      ? Math.round(attempts.reduce((sum, a) => sum + a.percentage, 0) / totalExams)
      : 0;

  const recentAvg =
    attempts.length >= 3
      ? Math.round(
          attempts.slice(0, 3).reduce((sum, a) => sum + a.percentage, 0) / 3,
        )
      : avgAccuracy;
  const trendDelta = attempts.length >= 4 ? recentAvg - avgAccuracy : 0;

  const pendingMistakes = mistakes.filter((m) => m.status === 'needs_review');

  // --- SRS Chapter Schedule ---
  const subjectMap = new Map(subjects.map((s, idx) => [s.id, { subject: s, idx }]));

  const chapterSrsList = chapters
    .map((ch) => {
      const parent = subjectMap.get(ch.subjectId);
      const dueState = getSrsDueState(ch.nextReviewAtMs, ch.reviewCount);
      const priority =
        dueState === 'overdue'
          ? 0
          : dueState === 'due_today'
            ? 1
            : dueState === 'unscheduled'
              ? 2
              : 3;
      return {
        chapter: ch,
        subject: parent?.subject || null,
        subjectIdx: parent?.idx ?? 0,
        dueState,
        priority,
      };
    })
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (a.chapter.nextReviewAtMs ?? 0) - (b.chapter.nextReviewAtMs ?? 0);
    });

  const dueNowItems = chapterSrsList.filter((item) => item.priority <= 2);

  // Subject-wise SRS filtering
  const activeSrsSubjectId =
    selectedSrsSubjectId === 'all' ||
    subjects.some((s) => s.id === selectedSrsSubjectId)
      ? selectedSrsSubjectId
      : 'all';
  const activeSrsSubject =
    activeSrsSubjectId === 'all'
      ? null
      : subjects.find((s) => s.id === activeSrsSubjectId) || null;

  const subjectFilteredSrsList =
    activeSrsSubjectId === 'all'
      ? chapterSrsList
      : chapterSrsList.filter((item) => item.chapter.subjectId === activeSrsSubjectId);
  const filteredDueNowItems = subjectFilteredSrsList.filter((item) => item.priority <= 2);
  const visibleSrsItems =
    srsFilter === 'due' ? filteredDueNowItems : subjectFilteredSrsList;

  // --- Graphical Chart Data ---
  // 1. Chronological Score Progression (oldest -> newest, last 15 exams)
  const timelineData = [...attempts]
    .reverse()
    .slice(-15)
    .map((att, index) => ({
      label: formatShortDate(att.createdAt?.toMillis(), lang) || `#${index + 1}`,
      score: att.percentage,
      subject: att.subjectName,
      mode: formatExamType(att.examType, lang),
      detail: `${att.earnedScore}/${att.maxScore}`,
    }));

  // 2. Subject-wise Average Accuracy Bar Chart
  const subjectPerformanceData = subjects
    .map((sub, idx) => {
      const subAttempts = attempts.filter((a) => a.subjectId === sub.id);
      const avg =
        subAttempts.length > 0
          ? Math.round(
              subAttempts.reduce((sum, a) => sum + a.percentage, 0) /
                subAttempts.length,
            )
          : 0;
      const theme = getColorTheme(sub.color, idx);
      return {
        id: sub.id,
        code: sub.code,
        name: sub.name,
        accuracy: avg,
        exams: subAttempts.length,
        fill: theme.chartHex,
      };
    })
    .filter((d) => d.exams > 0);

  const handleSrsQuickRate = async (chapter: Chapter, quality: SrsQuality) => {
    setUpdatingSrsId(chapter.id);
    try {
      await recordChapterSrsReview(chapter, quality);
    } finally {
      setUpdatingSrsId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {lang === 'bn'
              ? 'পারফরম্যান্স ট্র্যাকিং ড্যাশবোর্ড ও এসআরএস রিমাইন্ডার'
              : 'Performance Dashboard & SRS Reminders'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'আপনার পরীক্ষার অগ্রগতি গ্রাফে পর্যবেক্ষণ করুন এবং স্পেসড রিপিটিশন (SRS) রিমাইন্ডার অনুযায়ী দুর্বল অধ্যায় রিভিশন দিন।'
              : 'Track score progression across subjects visually and stay ahead of Spaced Repetition (SRS) chapter reviews.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subjects.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onStartGeminiLiveTest(subjects[0].id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-indigo-700" />
                <span>
                  {lang === 'bn' ? 'টেক টেস্ট উইথ জেমিনি' : 'Test with Gemini'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onStartExam(subjects[0].id, undefined, 'oral')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-rose-600" />
                <span>{lang === 'bn' ? 'মৌখিক পরীক্ষা (Viva)' : 'Oral Viva'}</span>
              </button>
              <button
                type="button"
                onClick={() => onStartExam(subjects[0].id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'নতুন পরীক্ষা শুরু' : 'Start Exam'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'গড় পারফরম্যান্স' : 'Average Accuracy'}
          </p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold text-blue-700 font-mono tabular-nums">
              {avgAccuracy}%
            </span>
            {trendDelta !== 0 && (
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  trendDelta > 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {trendDelta > 0 ? `+${trendDelta}%` : `${trendDelta}%`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {totalExams} {lang === 'bn' ? 'টি সম্পন্ন পরীক্ষা' : 'completed exams'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'এসআরএস রিভিশন বাকি' : 'SRS Reviews Due'}
          </p>
          <p
            className={`mt-2 text-3xl font-bold font-mono tabular-nums ${
              dueNowItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {dueNowItems.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {lang === 'bn'
              ? `মোট ${chapters.length}টি চ্যাপ্টারের মধ্যে`
              : `out of ${chapters.length} total chapters`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'বিষয় ও চ্যাপ্টার' : 'Subjects & Chapters'}
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {subjects.length}
            <span className="text-base font-normal text-slate-400">
              {' '}
              / {chapters.length}
            </span>
          </p>
          <button
            type="button"
            onClick={onGoToSubjects}
            className="mt-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
          >
            {lang === 'bn' ? 'রঙিন গ্রিড পরিচালনা করুন →' : 'Manage colorful grid →'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'সংশোধন বাকি ভুল' : 'Pending Mistakes'}
          </p>
          <p
            className={`mt-2 text-3xl font-bold font-mono tabular-nums ${
              pendingMistakes.length > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {pendingMistakes.length}
          </p>
          <button
            type="button"
            onClick={onGoToMistakes}
            className="mt-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
          >
            {lang === 'bn' ? 'ভুল রিভিউ খুলুন →' : 'Open mistake bank →'}
          </button>
        </div>
      </div>

      {/* Graphical Performance Tracker (2 Interactive Recharts Panels) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Score Progression Over Time */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'bn'
                  ? 'গ্রাফিক্যাল পারফরম্যান্স ট্র্যাকার (স্কোর অগ্রগতি)'
                  : 'Graphical Performance Tracker (Score Trend)'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? 'সাম্প্রতিক ১৫টি পরীক্ষার শতকরা (%) ফলাফল'
                  : 'Percentage accuracy across your last 15 completed exams'}
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-blue-700 shrink-0" />
          </div>

          {timelineData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-6 space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                {lang === 'bn'
                  ? 'গ্রাফ দেখার জন্য প্রথম পরীক্ষাটি সম্পন্ন করুন'
                  : 'Complete your first exam to plot your performance curve'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm">
                {lang === 'bn'
                  ? 'প্রতিটি পরীক্ষা জমা দেওয়ার সাথে সাথেই আপনার অগ্রগতির গ্রাফ স্বয়ংক্রিয়ভাবে হালনাগাদ হবে।'
                  : 'Every completed MCQ, Written, Quiz, or Oral Viva exam automatically updates your progress chart.'}
              </p>
              {subjects.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onStartExam(subjects[0].id)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {lang === 'bn' ? 'প্রথম পরীক্ষা শুরু করুন' : 'Start First Exam'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToSubjects}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {lang === 'bn' ? 'প্রথমে বিষয় যোগ করুন' : 'Add Subjects First'}
                </button>
              )}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={timelineData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${value}%`,
                      lang === 'bn' ? 'স্কোর' : 'Score',
                    ]}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload as
                        | { subject?: string; mode?: string; detail?: string }
                        | undefined;
                      if (!row) return '';
                      return `${row.subject || ''} · ${row.mode || ''} (${row.detail || ''})`;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#1D4ED8"
                    strokeWidth={2.5}
                    fill="url(#scoreFill)"
                    activeDot={{ r: 5, fill: '#1D4ED8' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Subject-Wise Accuracy Bar Chart */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn' ? 'বিষয়ভিত্তিক দক্ষতা তুলনা' : 'Subject Accuracy Comparison'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'প্রতিটি বিষয়ের গড় শতকরা নম্বর (আপনার নির্বাচিত রঙে)'
                : 'Average score per subject colored by your custom theme'}
            </p>
          </div>

          {subjectPerformanceData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-slate-50 border border-dashed border-slate-200 rounded-lg p-6">
              <p className="text-sm font-medium text-slate-700">
                {lang === 'bn'
                  ? 'এখনো কোনো বিষয়ভিত্তিক ডেটা নেই'
                  : 'No subject scores recorded yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'bn'
                  ? 'একাধিক বিষয়ে পরীক্ষা দিলে এখানে তুলনামূলক বার চার্ট দেখা যাবে।'
                  : 'Take exams across your subjects to compare strengths and weak spots.'}
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={subjectPerformanceData}
                  margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="code"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${value}%`,
                      lang === 'bn' ? 'গড় স্কোর' : 'Avg Accuracy',
                    ]}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload as
                        | { name?: string; exams?: number }
                        | undefined;
                      if (!row) return '';
                      return `${row.name || ''} (${row.exams || 0} ${
                        lang === 'bn' ? 'পরীক্ষা' : 'exams'
                      })`;
                    }}
                  />
                  <Bar dataKey="accuracy" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {subjectPerformanceData.map((entry) => (
                      <Cell key={entry.id} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* SRS Spaced Repetition Reminders Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn'
                ? 'এসআরএস (Spaced Repetition) রিভিশন রিমাইন্ডার'
                : 'SRS Spaced Repetition Reminders'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'স্মৃতি ধরে রাখতে সময়মতো চ্যাপ্টার রিভিশন দিন—পরীক্ষা বা রিভিউ শেষ হলে পরবর্তী তারিখ স্বয়ংক্রিয়ভাবে নির্ধারিত হয়।'
                : 'Review due chapters at optimal memory intervals — completing an exam or logging a review automatically advances your SRS schedule.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSrsFilter('due')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                srsFilter === 'due'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'bn'
                ? `রিভিশন বাকি (${filteredDueNowItems.length})`
                : `Due Now (${filteredDueNowItems.length})`}
            </button>
            <button
              type="button"
              onClick={() => setSrsFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                srsFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'bn'
                ? `সব চ্যাপ্টার (${subjectFilteredSrsList.length})`
                : `All Chapters (${subjectFilteredSrsList.length})`}
            </button>
          </div>
        </div>

        {/* Subject-Wise Filter Tab Bar */}
        {subjects.length > 0 && (
          <div
            role="tablist"
            aria-label={lang === 'bn' ? 'বিষয়ভিত্তিক এসআরএস ফিল্টার' : 'Filter SRS reminders by subject'}
            className="px-6 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center gap-2 overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSrsSubjectId === 'all'}
              onClick={() => setSelectedSrsSubjectId('all')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSrsSubjectId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>{lang === 'bn' ? 'সব বিষয়' : 'All Subjects'}</span>
              <span
                className={`font-mono tabular-nums ${
                  activeSrsSubjectId === 'all' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {srsFilter === 'due' ? dueNowItems.length : chapterSrsList.length}
              </span>
            </button>

            {subjects.map((sub, idx) => {
              const theme = getColorTheme(sub.color, idx);
              const isSelected = activeSrsSubjectId === sub.id;
              const subItems = chapterSrsList.filter((i) => i.chapter.subjectId === sub.id);
              const subDueCount = subItems.filter((i) => i.priority <= 2).length;
              const tabCount = srsFilter === 'due' ? subDueCount : subItems.length;

              return (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedSrsSubjectId(sub.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-sm shrink-0 ${theme.swatchBg}`}
                  />
                  <span>{sub.name}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      isSelected
                        ? 'text-slate-300'
                        : subDueCount > 0 && srsFilter === 'due'
                          ? 'text-amber-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {tabCount}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {visibleSrsItems.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            {chapters.length === 0 ? (
              <>
                <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {lang === 'bn'
                    ? 'কোনো চ্যাপ্টার এখনো যুক্ত হয়নি'
                    : 'No chapters scheduled yet'}
                </p>
                <button
                  type="button"
                  onClick={onGoToSubjects}
                  className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {lang === 'bn' ? 'বিষয় ও চ্যাপ্টার যোগ করুন' : 'Add Subjects & Chapters'}
                </button>
              </>
            ) : activeSrsSubject && subjectFilteredSrsList.length === 0 ? (
              <>
                <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {lang === 'bn'
                    ? `"${activeSrsSubject.name}" বিষয়ে এখনো কোনো চ্যাপ্টার যোগ করা হয়নি।`
                    : `No chapters added under "${activeSrsSubject.name}" yet.`}
                </p>
                <button
                  type="button"
                  onClick={onGoToSubjects}
                  className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {lang === 'bn' ? 'চ্যাপ্টার যোগ করুন' : 'Add Chapters'}
                </button>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  {activeSrsSubject
                    ? lang === 'bn'
                      ? `"${activeSrsSubject.name}" বিষয়ের আজকের সব এসআরএস রিভিশন সম্পন্ন হয়েছে।`
                      : `All caught up! No overdue SRS reviews for "${activeSrsSubject.name}".`
                    : lang === 'bn'
                      ? 'দারুণ! আজকের সব এসআরএস রিভিশন সম্পন্ন হয়েছে।'
                      : 'All caught up! No overdue SRS chapter reviews right now.'}
                </p>
                {srsFilter === 'due' && subjectFilteredSrsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSrsFilter('all')}
                    className="mt-1 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    {lang === 'bn'
                      ? `সব ${subjectFilteredSrsList.length}টি চ্যাপ্টার দেখুন`
                      : `View all ${subjectFilteredSrsList.length} chapter(s)`}
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleSrsItems.slice(0, 12).map((item) => {
              const { chapter, subject, subjectIdx, dueState } = item;
              const theme = getColorTheme(chapter.color || subject?.color, subjectIdx);
              const isBusy = updatingSrsId === chapter.id;
              const dueLabel = formatSrsDueLabel(
                chapter.nextReviewAtMs,
                chapter.reviewCount,
                lang,
              );

              return (
                <div
                  key={chapter.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`font-mono font-semibold ${theme.accentText}`}>
                        {chapter.code}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-medium text-slate-600">
                        {subject?.name || '—'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {lang === 'bn'
                          ? `SRS ধাপ ${chapter.srsLevel ?? 0} (${chapter.srsIntervalDays ?? 1} দিন)`
                          : `SRS Lv ${chapter.srsLevel ?? 0} (${chapter.srsIntervalDays ?? 1}d)`}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                      {chapter.name}
                    </p>
                    <p
                      className={`mt-1 inline-flex items-center gap-1.5 text-xs font-medium ${
                        dueState === 'overdue'
                          ? 'text-red-700'
                          : dueState === 'due_today' || dueState === 'unscheduled'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {dueState === 'overdue' ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : dueState === 'upcoming' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{dueLabel}</span>
                    </p>
                  </div>

                  {/* Action Buttons: Quick SRS Rating OR Launch Exam */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSrsQuickRate(chapter, 'again')}
                        title={lang === 'bn' ? 'আগামীকাল আবার মনে করাবে' : 'Review again in 1 day'}
                        className="px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-white rounded transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'bn' ? 'আবার (১দি)' : 'Again (1d)'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSrsQuickRate(chapter, 'good')}
                        title={lang === 'bn' ? 'ভালো মনে আছে — পরবর্তী ধাপে যান' : 'Good recall — next interval'}
                        className="px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-white rounded transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'bn' ? 'ভালো' : 'Good'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSrsQuickRate(chapter, 'easy')}
                        title={lang === 'bn' ? 'খুব সহজ — দীর্ঘ বিরতি' : 'Easy — longer interval'}
                        className="px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-white rounded transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'bn' ? 'সহজ' : 'Easy'}
                      </button>
                    </div>

                    {subject && (
                      <button
                        type="button"
                        onClick={() => onStartExam(subject.id, chapter.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'রিভিশন পরীক্ষা' : 'Quiz Now'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
