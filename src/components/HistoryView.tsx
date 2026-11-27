import { useState } from 'react';
import { History, Trash2, ChevronRight, X, Play } from 'lucide-react';
import type { ExamAttempt, Subject, ExamType, UILanguage } from '../types';
import { deleteExamAttempt } from '../lib/firebase';
import { formatDateTime, formatExamType, formatSeconds } from '../lib/i18n';
import { ExamResultReport } from './ExamResultReport';

interface Props {
  lang: UILanguage;
  attempts: ExamAttempt[];
  subjects: Subject[];
  onStartNewExam: () => void;
  onOpenMistakes: () => void;
}

export function HistoryView({
  lang,
  attempts,
  subjects,
  onStartNewExam,
  onOpenMistakes,
}: Props) {
  const [filterSubjectId, setFilterSubjectId] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | ExamType>('all');
  const [inspectAttemptId, setInspectAttemptId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const inspectingAttempt = attempts.find((a) => a.id === inspectAttemptId) || null;

  if (inspectingAttempt) {
    return (
      <ExamResultReport
        lang={lang}
        subjectName={inspectingAttempt.subjectName}
        chapterLabels={inspectingAttempt.chapterLabels}
        examType={inspectingAttempt.examType}
        difficulty={inspectingAttempt.difficulty}
        allocatedSeconds={inspectingAttempt.allocatedSeconds}
        timeSpentSeconds={inspectingAttempt.timeSpentSeconds}
        earnedScore={inspectingAttempt.earnedScore}
        maxScore={inspectingAttempt.maxScore}
        percentage={inspectingAttempt.percentage}
        overallFeedback={inspectingAttempt.overallFeedback}
        questions={inspectingAttempt.questions}
        onBack={() => setInspectAttemptId(null)}
        backLabel={lang === 'bn' ? 'পরীক্ষার ইতিহাসে ফিরে যান' : 'Back to Exam History'}
        onOpenMistakes={onOpenMistakes}
      />
    );
  }

  const filtered = attempts.filter((att) => {
    if (filterSubjectId !== 'all' && att.subjectId !== filterSubjectId) return false;
    if (filterType !== 'all' && att.examType !== filterType) return false;
    return true;
  });

  const avgScore =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((sum, a) => sum + a.percentage, 0) / attempts.length,
        )
      : 0;
  const bestScore =
    attempts.length > 0 ? Math.max(...attempts.map((a) => a.percentage)) : 0;
  const totalQuestionsPracticed = attempts.reduce(
    (sum, a) => sum + a.totalQuestions,
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {lang === 'bn' ? 'অতীতের পরীক্ষার ইতিহাস' : 'Permanent Exam History'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'আপনার সকল সম্পন্ন পরীক্ষার স্কোর, সময় ও প্রতিটি প্রশ্নের উত্তর এখানে স্থায়ীভাবে জমা আছে।'
              : 'Every completed exam attempt, score, timing, and detailed feedback report is permanently archived here.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewExam}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{lang === 'bn' ? 'নতুন পরীক্ষা দিন' : 'Take New Exam'}</span>
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'মোট সম্পন্ন পরীক্ষা' : 'Total Exams'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {attempts.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'গড় সঠিকতা' : 'Average Accuracy'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-blue-700 font-mono tabular-nums">
            {avgScore}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'সর্বোচ্চ স্কোর' : 'Best Score'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {bestScore}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'মোট অনুশীলিত প্রশ্ন' : 'Questions Practiced'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {totalQuestionsPracticed}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['all', 'mcq', 'true_false', 'written', 'quiz', 'oral'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterType === t
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'all'
                ? lang === 'bn'
                  ? 'সব ধরন'
                  : 'All Modes'
                : formatExamType(t, lang)}
            </button>
          ))}
        </div>

        <select
          value={filterSubjectId}
          onChange={(e) => setFilterSubjectId(e.target.value)}
          aria-label="Filter history by subject"
          className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="all">{lang === 'bn' ? 'সব বিষয়' : 'All Subjects'}</option>
          {subjects.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {sub.code} — {sub.name}
            </option>
          ))}
        </select>
      </div>

      {/* Attempts List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <History className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-base font-semibold text-slate-900">
            {attempts.length === 0
              ? lang === 'bn'
                ? 'এখনো কোনো পরীক্ষা সম্পন্ন হয়নি'
                : 'No completed exams yet'
              : lang === 'bn'
                ? 'এই ফিল্টারে কোনো পরীক্ষা পাওয়া যায়নি'
                : 'No exams match this filter'}
          </p>
          <p className="text-sm text-slate-500">
            {lang === 'bn'
              ? 'পরীক্ষা জমা দেওয়ার সাথে সাথেই সম্পূর্ণ ফলাফল এখানে স্থায়ীভাবে সংরক্ষিত হবে।'
              : 'Once you submit an exam, your complete report will be permanently stored here.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-5">{lang === 'bn' ? 'বিষয় ও চ্যাপ্টার' : 'Subject & Chapters'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'ধরন' : 'Mode'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'স্কোর' : 'Score'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'সময়' : 'Time'}</th>
                  <th className="py-3.5 px-4">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3.5 px-5 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((att) => {
                  const scoreColor =
                    att.percentage >= 80
                      ? 'text-emerald-700'
                      : att.percentage >= 50
                        ? 'text-amber-700'
                        : 'text-red-700';

                  return (
                    <tr key={att.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-4 px-5">
                        <button
                          type="button"
                          onClick={() => setInspectAttemptId(att.id)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                            {att.subjectName}
                          </p>
                          <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">
                            {att.chapterLabels.join(', ')}
                          </p>
                        </button>
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {formatExamType(att.examType, lang)}
                      </td>
                      <td className="py-4 px-4 font-mono tabular-nums whitespace-nowrap">
                        <span className={`font-bold ${scoreColor}`}>{att.percentage}%</span>
                        <span className="text-xs text-slate-500 ml-2">
                          ({att.earnedScore}/{att.maxScore})
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatSeconds(att.timeSpentSeconds)} / {formatSeconds(att.allocatedSeconds)}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(att.createdAt?.toMillis(), lang)}
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectAttemptId(att.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          >
                            <span>{lang === 'bn' ? 'রিভিউ' : 'Review'}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === att.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteExamAttempt(att.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                              >
                                {lang === 'bn' ? 'মুছুন' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(att.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                              aria-label="Delete history record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
