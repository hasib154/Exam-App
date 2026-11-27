import { CheckCircle2, XCircle, AlertCircle, Clock, ArrowLeft, BookOpen } from 'lucide-react';
import type { EvaluatedQuestion, ExamType, Difficulty, UILanguage } from '../types';
import { formatDifficulty, formatExamType, formatQuestionType, formatSeconds } from '../lib/i18n';

interface Props {
  lang: UILanguage;
  subjectName: string;
  chapterLabels: string[];
  examType: ExamType;
  difficulty: Difficulty;
  allocatedSeconds: number;
  timeSpentSeconds: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
  overallFeedback: string;
  questions: EvaluatedQuestion[];
  mistakesSavedCount?: number;
  onBack: () => void;
  backLabel?: string;
  onOpenMistakes?: () => void;
}

export function ExamResultReport({
  lang,
  subjectName,
  chapterLabels,
  examType,
  difficulty,
  allocatedSeconds,
  timeSpentSeconds,
  earnedScore,
  maxScore,
  percentage,
  overallFeedback,
  questions,
  mistakesSavedCount,
  onBack,
  backLabel,
  onOpenMistakes,
}: Props) {
  const correctCount = questions.filter((q) => q.status === 'correct').length;
  const partialCount = questions.filter((q) => q.status === 'partial').length;
  const incorrectCount = questions.filter((q) => q.status === 'incorrect').length;

  return (
    <div className="space-y-8">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel || (lang === 'bn' ? 'ফিরে যান' : 'Go Back')}</span>
          </button>
          <h1 className="text-2xl font-bold text-slate-900">
            {lang === 'bn' ? 'পরীক্ষার ফলাফল ও ফিডব্যাক' : 'Exam Results & Instant Feedback'}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className="font-medium text-slate-700">{subjectName}</span>
            <span aria-hidden="true">·</span>
            <span>{formatExamType(examType, lang)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDifficulty(difficulty, lang)}</span>
            {chapterLabels.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-md">{chapterLabels.join(', ')}</span>
              </>
            )}
          </div>
        </div>

        {onOpenMistakes && (incorrectCount + partialCount > 0) && (
          <button
            type="button"
            onClick={onOpenMistakes}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>{lang === 'bn' ? 'ভুল রিভিউ দেখুন' : 'Open Mistake Bank'}</span>
          </button>
        )}
      </div>

      {/* 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'মোট স্কোর' : 'Total Score'}
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {earnedScore}
            <span className="text-base font-normal text-slate-500"> / {maxScore}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'সঠিকতার হার' : 'Accuracy'}
          </p>
          <p className="mt-2 text-3xl font-bold text-blue-700 font-mono tabular-nums">
            {percentage}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'ব্যয়িত সময়' : 'Time Spent'}
          </p>
          <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
            <Clock className="w-4 h-4 text-slate-400 self-center shrink-0" />
            <span className="text-2xl font-bold text-slate-900">
              {formatSeconds(timeSpentSeconds)}
            </span>
            <span className="text-xs text-slate-500">/ {formatSeconds(allocatedSeconds)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {lang === 'bn' ? 'প্রশ্নের বিশ্লেষণ' : 'Question Breakdown'}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              {correctCount} {lang === 'bn' ? 'সঠিক' : 'Right'}
            </span>
            {partialCount > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                <AlertCircle className="w-4 h-4" />
                {partialCount} {lang === 'bn' ? 'আংশিক' : 'Partial'}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
              <XCircle className="w-4 h-4" />
              {incorrectCount} {lang === 'bn' ? 'ভুল' : 'Wrong'}
            </span>
          </div>
        </div>
      </div>

      {/* Diagnostic Overall Feedback */}
      {overallFeedback && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-2">
            {lang === 'bn' ? 'তাৎক্ষণিক মূল্যায়ন ও পরামর্শ' : 'Diagnostic Evaluation & Study Advice'}
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {overallFeedback}
          </p>
          {typeof mistakesSavedCount === 'number' && mistakesSavedCount > 0 && (
            <p className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
              {lang === 'bn'
                ? `${mistakesSavedCount}টি ভুল বা আংশিক সঠিক প্রশ্ন স্থায়ীভাবে আপনার ভুল রিভিউ তালিকায় সংরক্ষিত হয়েছে।`
                : `${mistakesSavedCount} incorrect or partial question(s) have been permanently saved to your Mistake Bank for future review.`}
            </p>
          )}
        </div>
      )}

      {/* Question-by-Question Review */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          {lang === 'bn' ? 'প্রশ্নভিত্তিক বিস্তারিত ফিডব্যাক' : 'Question-by-Question Review'}
        </h2>

        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {questions.map((q, idx) => {
            const isCorrect = q.status === 'correct';
            const isPartial = q.status === 'partial';

            return (
              <article key={q.id || idx} className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {typeof q.setNumber === 'number'
                        ? lang === 'bn'
                          ? `সেট ${q.setNumber} · প্রশ্ন (${q.setPosition === 'a' ? 'ক' : q.setPosition === 'b' ? 'খ' : 'গ'})`
                          : `Set ${q.setNumber} · Part (${q.setPosition || idx + 1})`
                        : lang === 'bn'
                          ? `প্রশ্ন ${idx + 1}`
                          : `Q${idx + 1}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {q.writtenCategory === 'math_problem'
                        ? lang === 'bn'
                          ? 'গাণিতিক সমস্যা'
                          : 'Math Problem'
                        : q.writtenCategory === 'definition_derivation_explanation'
                          ? lang === 'bn'
                            ? 'সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যা'
                            : 'Definition, Derivation & Explanation'
                          : formatQuestionType(q.questionType, lang)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.chapterLabel}</span>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-semibold font-mono tabular-nums">
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'সঠিক' : 'Correct'}</span>
                      </span>
                    ) : isPartial ? (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <AlertCircle className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'আংশিক সঠিক' : 'Partial'}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <XCircle className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'ভুল' : 'Incorrect'}</span>
                      </span>
                    )}
                    <span className="text-slate-600">
                      {q.earnedMarks} / {q.maxMarks}
                    </span>
                  </div>
                </div>

                <h3 className="text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                  {q.questionText}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <p className="text-xs font-medium text-slate-500 mb-1.5">
                      {lang === 'bn' ? 'আপনার উত্তর' : 'Your Answer'}
                    </p>
                    <p
                      className={`whitespace-pre-line leading-relaxed ${
                        q.userAnswer ? 'text-slate-900' : 'text-slate-400 italic'
                      }`}
                    >
                      {q.userAnswer || (lang === 'bn' ? 'কোনো উত্তর দেওয়া হয়নি' : 'Not answered')}
                    </p>
                  </div>

                  <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-lg p-4">
                    <p className="text-xs font-medium text-emerald-800 mb-1.5">
                      {q.questionType === 'written' || q.questionType === 'short_answer'
                        ? lang === 'bn'
                          ? 'আদর্শ উত্তর'
                          : 'Model Answer'
                        : lang === 'bn'
                          ? 'সঠিক উত্তর'
                          : 'Correct Answer'}
                    </p>
                    <p className="text-slate-900 whitespace-pre-line leading-relaxed">
                      {q.correctAnswer}
                    </p>
                  </div>
                </div>

                <div className="pt-2 text-sm text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900 mr-1.5">
                    {lang === 'bn' ? 'ব্যাখ্যা ও ফিডব্যাক:' : 'Feedback & Explanation:'}
                  </span>
                  <span className="whitespace-pre-line">{q.feedback || q.explanation}</span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
