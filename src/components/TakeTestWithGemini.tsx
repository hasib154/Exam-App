import { useState, useRef, useEffect } from 'react';
import {
  Play,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Lightbulb,
  ArrowRight,
  Save,
  Mic,
  Square,
  MessageSquare,
  BookOpen,
} from 'lucide-react';
import type {
  Subject,
  Chapter,
  Material,
  UILanguage,
  CoreDifficulty,
  Difficulty,
  ExamLanguage,
  EvaluatedQuestion,
  GeneratedQuestion,
  AdaptiveChapterPayload,
} from '../types';
import {
  COMMON_CHAPTER_ID,
  saveExamAttemptAndMistakes,
  recordChaptersSrsAfterExam,
} from '../lib/firebase';
import { formatDifficulty, formatQuestionType } from '../lib/i18n';
import { ExamResultReport } from './ExamResultReport';

type LiveTestStyle = 'mixed' | 'mcq' | 'written' | 'true_false' | 'math_problem';

interface LiveQuestion extends GeneratedQuestion {
  hint?: string;
}

interface LiveEvaluationResult {
  evaluation: EvaluatedQuestion;
  keyTakeaway: string;
  nextDifficulty: CoreDifficulty;
}

interface CompletedLiveSummary {
  subjectName: string;
  chapterLabels: string[];
  difficulty: Difficulty;
  timeSpentSeconds: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
  overallFeedback: string;
  questions: EvaluatedQuestion[];
  mistakesSavedCount: number;
}

interface Props {
  lang: UILanguage;
  ownerId: string;
  subjects: Subject[];
  chapters: Chapter[];
  materials: Material[];
  preselectedSubjectId: string | null;
  preselectedChapterId: string | null;
  onOpenMistakes: () => void;
  onGoToSubjects: () => void;
  onAskAiChat: (subjectId: string, chapterId: string | undefined, prompt: string) => void;
}

export function TakeTestWithGemini({
  lang,
  ownerId,
  subjects,
  chapters,
  materials,
  preselectedSubjectId,
  preselectedChapterId,
  onOpenMistakes,
  onGoToSubjects,
  onAskAiChat,
}: Props) {
  const [subjectId, setSubjectId] = useState<string>(
    preselectedSubjectId || subjects[0]?.id || '',
  );
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>(() =>
    preselectedChapterId ? [preselectedChapterId] : [],
  );
  const [style, setStyle] = useState<LiveTestStyle>('mixed');
  const [difficultyMode, setDifficultyMode] = useState<Difficulty>('adaptive');
  const [examLang, setExamLang] = useState<ExamLanguage>(lang === 'bn' ? 'bn' : 'en');

  // Active live test state
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionChaptersPayload, setSessionChaptersPayload] = useState<
    AdaptiveChapterPayload[]
  >([]);
  const [sessionChapterLabels, setSessionChapterLabels] = useState<string[]>([]);
  const [currentDifficulty, setCurrentDifficulty] = useState<CoreDifficulty>('medium');
  const [currentQuestion, setCurrentQuestion] = useState<LiveQuestion | null>(null);
  const [userAnswer, setUserAnswer] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [latestEval, setLatestEval] = useState<LiveEvaluationResult | null>(null);
  const [history, setHistory] = useState<EvaluatedQuestion[]>([]);
  const [askedTexts, setAskedTexts] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number>(Date.now());

  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedSummary, setCompletedSummary] =
    useState<CompletedLiveSummary | null>(null);

  // Voice input support for written / math answers
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (preselectedSubjectId) {
      setSubjectId(preselectedSubjectId);
      if (preselectedChapterId) {
        setSelectedChapterIds([preselectedChapterId]);
      } else {
        setSelectedChapterIds(
          chapters
            .filter((c) => c.subjectId === preselectedSubjectId)
            .map((c) => c.id),
        );
      }
    }
  }, [preselectedSubjectId, preselectedChapterId, chapters]);

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const effectiveSubject =
    subjects.find((s) => s.id === subjectId) || subjects[0] || null;
  const subjectChapters = effectiveSubject
    ? chapters.filter((c) => c.subjectId === effectiveSubject.id)
    : [];

  useEffect(() => {
    if (!effectiveSubject) return;
    const valid = new Set(subjectChapters.map((c) => c.id));
    const filtered = selectedChapterIds.filter((id) => valid.has(id));
    if (filtered.length === 0 && subjectChapters.length > 0) {
      setSelectedChapterIds(subjectChapters.map((c) => c.id));
    }
  }, [effectiveSubject?.id, subjectChapters.length]);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const preferred = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferred
        ? new MediaRecorder(stream, { mimeType: preferred })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 400) return;
        setTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = String(reader.result || '');
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            reader.onerror = () => reject(new Error('Audio read failed'));
            reader.readAsDataURL(blob);
          });
          const resp = await fetch('/api/transcribe-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base64Audio,
              mimeType,
              language: examLang,
            }),
          });
          const data = (await resp.json()) as { transcript?: string; error?: string };
          if (!resp.ok || !data.transcript) {
            throw new Error(data.error || 'Transcription failed');
          }
          setUserAnswer((prev) =>
            prev.trim() ? `${prev.trim()} ${data.transcript}` : data.transcript || '',
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError(
        lang === 'bn'
          ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। নিচে টাইপ করে উত্তর দিন।'
          : 'Microphone access denied. Type your answer below instead.',
      );
    }
  };

  const fetchNextQuestion = async (
    targetDifficulty: CoreDifficulty,
    chaptersPayload: AdaptiveChapterPayload[],
    prevTexts: string[],
    qIdx: number,
  ) => {
    if (!effectiveSubject) return;
    setLoadingQuestion(true);
    setError(null);
    setLatestEval(null);
    setUserAnswer('');
    setShowHint(false);

    try {
      const resp = await fetch('/api/gemini-live-test/question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: effectiveSubject.name,
          subjectCode: effectiveSubject.code,
          chapters: chaptersPayload,
          style,
          difficulty: targetDifficulty,
          language: examLang,
          previousQuestionTexts: prevTexts,
          questionIndex: qIdx,
        }),
      });
      const data = (await resp.json()) as { question?: LiveQuestion; error?: string };
      if (!resp.ok || !data.question) {
        throw new Error(data.error || 'Could not generate live question.');
      }
      setCurrentQuestion(data.question);
      setAskedTexts((prev) => [...prev, data.question!.questionText]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingQuestion(false);
    }
  };

  const handleStartLiveTest = async () => {
    if (!effectiveSubject) return;
    const chosen = subjectChapters.filter((c) => selectedChapterIds.includes(c.id));
    if (chosen.length === 0) {
      setError(
        lang === 'bn'
          ? 'অন্তত একটি চ্যাপ্টার নির্বাচন করুন।'
          : 'Please select at least one chapter.',
      );
      return;
    }

    const commonMats = materials
      .filter(
        (m) =>
          m.subjectId === effectiveSubject.id &&
          (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
      )
      .map((m) => ({
        title: `[Common Subject Source] ${m.title}`,
        extractedText: m.extractedText,
      }));

    const payload: AdaptiveChapterPayload[] = chosen.map((ch, idx) => ({
      id: ch.id,
      code: ch.code,
      name: ch.name,
      materials: [
        ...materials
          .filter((m) => m.chapterId === ch.id)
          .map((m) => ({ title: m.title, extractedText: m.extractedText })),
        ...(idx === 0 ? commonMats : []),
      ],
    }));

    const startDiff: CoreDifficulty =
      difficultyMode === 'adaptive' ? 'medium' : difficultyMode;

    setSessionChaptersPayload(payload);
    setSessionChapterLabels(chosen.map((c) => `${c.code} — ${c.name}`));
    setCurrentDifficulty(startDiff);
    setHistory([]);
    setAskedTexts([]);
    setStreak(0);
    setCompletedSummary(null);
    setStartedAtMs(Date.now());
    setSessionActive(true);

    await fetchNextQuestion(startDiff, payload, [], 0);
  };

  const handleEvaluateAnswer = async () => {
    if (!effectiveSubject || !currentQuestion || evaluating) return;
    stopRecording();
    setEvaluating(true);
    setError(null);

    try {
      const resp = await fetch('/api/gemini-live-test/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: effectiveSubject.name,
          language: examLang,
          currentDifficulty,
          question: {
            ...currentQuestion,
            userAnswer,
          },
        }),
      });
      const data = (await resp.json()) as {
        evaluation?: EvaluatedQuestion;
        keyTakeaway?: string;
        nextDifficulty?: CoreDifficulty;
        error?: string;
      };

      if (!resp.ok || !data.evaluation) {
        throw new Error(data.error || 'Could not evaluate answer.');
      }

      const nextDiff: CoreDifficulty =
        difficultyMode === 'adaptive'
          ? data.nextDifficulty || currentDifficulty
          : difficultyMode;

      setLatestEval({
        evaluation: data.evaluation,
        keyTakeaway: data.keyTakeaway || '',
        nextDifficulty: nextDiff,
      });
      setHistory((prev) => [...prev, data.evaluation!]);
      setStreak((prev) => (data.evaluation!.status === 'correct' ? prev + 1 : 0));
      setCurrentDifficulty(nextDiff);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEvaluating(false);
    }
  };

  const handleFinishAndSave = async () => {
    if (!effectiveSubject) return;
    if (history.length === 0) {
      setSessionActive(false);
      setCurrentQuestion(null);
      return;
    }

    setSavingSession(true);
    setError(null);
    try {
      const timeSpentSeconds = Math.max(
        10,
        Math.round((Date.now() - startedAtMs) / 1000),
      );
      const earnedScore =
        Math.round(history.reduce((s, q) => s + q.earnedMarks, 0) * 10) / 10;
      const maxScore = Math.max(
        1,
        Math.round(history.reduce((s, q) => s + q.maxMarks, 0) * 10) / 10,
      );
      const percentage = Math.round((earnedScore / maxScore) * 100);
      const mistakesCount = history.filter((q) => q.status !== 'correct').length;

      const summaryFeedback =
        lang === 'bn'
          ? `জেমিনির সাথে রিয়েল-টাইম টেস্ট সম্পন্ন হয়েছে (${history.length}টি প্রশ্ন, স্কোর ${percentage}%)। ভুল বা আংশিক সঠিক প্রশ্নগুলো স্বয়ংক্রিয়ভাবে ভুল রিভিউ তালিকায় যুক্ত হয়েছে।`
          : `Live Gemini test session completed (${history.length} questions, ${percentage}% accuracy). Any missed or partial items have been archived to your Mistake Bank.`;

      const mappedExamType =
        style === 'mcq'
          ? 'mcq'
          : style === 'true_false'
            ? 'true_false'
            : style === 'written' || style === 'math_problem'
              ? 'written'
              : 'quiz';

      await saveExamAttemptAndMistakes(ownerId, {
        subjectId: effectiveSubject.id,
        subjectName: effectiveSubject.name,
        chapterIds: selectedChapterIds,
        chapterLabels: sessionChapterLabels,
        examType: mappedExamType,
        difficulty: difficultyMode,
        language: examLang,
        allocatedSeconds: Math.max(60, timeSpentSeconds),
        timeSpentSeconds,
        earnedScore,
        maxScore,
        percentage,
        overallFeedback: summaryFeedback,
        questions: history,
      });

      const testedChapters = chapters.filter((c) =>
        selectedChapterIds.includes(c.id),
      );
      if (testedChapters.length > 0) {
        try {
          await recordChaptersSrsAfterExam(testedChapters, percentage);
        } catch {
          // non-blocking SRS update
        }
      }

      setCompletedSummary({
        subjectName: effectiveSubject.name,
        chapterLabels: sessionChapterLabels,
        difficulty: difficultyMode,
        timeSpentSeconds,
        earnedScore,
        maxScore,
        percentage,
        overallFeedback: summaryFeedback,
        questions: history,
        mistakesSavedCount: mistakesCount,
      });
      setSessionActive(false);
      setCurrentQuestion(null);
      setLatestEval(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSession(false);
    }
  };

  if (completedSummary) {
    return (
      <ExamResultReport
        lang={lang}
        subjectName={completedSummary.subjectName}
        chapterLabels={completedSummary.chapterLabels}
        examType="quiz"
        difficulty={completedSummary.difficulty}
        allocatedSeconds={completedSummary.timeSpentSeconds}
        timeSpentSeconds={completedSummary.timeSpentSeconds}
        earnedScore={completedSummary.earnedScore}
        maxScore={completedSummary.maxScore}
        percentage={completedSummary.percentage}
        overallFeedback={completedSummary.overallFeedback}
        questions={completedSummary.questions}
        mistakesSavedCount={completedSummary.mistakesSavedCount}
        onBack={() => setCompletedSummary(null)}
        backLabel={
          lang === 'bn' ? 'আবার জেমিনির সাথে টেস্ট দিন' : 'Start Another Gemini Test'
        }
        onOpenMistakes={onOpenMistakes}
      />
    );
  }

  if (subjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
        <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-base font-bold text-slate-900">
          {lang === 'bn'
            ? 'টেস্ট শুরু করার আগে অন্তত একটি বিষয় ও চ্যাপ্টার যোগ করুন'
            : 'Add at least one subject and chapter first'}
        </p>
        <button
          type="button"
          onClick={onGoToSubjects}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
        >
          {lang === 'bn' ? 'বিষয় ও চ্যাপ্টার যোগ করুন' : 'Go to Subjects'}
        </button>
      </div>
    );
  }

  // --- LIVE REAL-TIME GEMINI TEST SESSION ---
  if (sessionActive && effectiveSubject) {
    const earnedTotal =
      Math.round(history.reduce((s, q) => s + q.earnedMarks, 0) * 10) / 10;
    const maxTotal =
      Math.round(history.reduce((s, q) => s + q.maxMarks, 0) * 10) / 10;
    const livePct = maxTotal > 0 ? Math.round((earnedTotal / maxTotal) * 100) : 0;

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Live Scoreboard Header */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              {lang === 'bn' ? 'টেক টেস্ট উইথ জেমিনি' : 'Take Test with Gemini'} —{' '}
              {effectiveSubject.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
              <span>
                {lang === 'bn' ? `প্রশ্ন #${history.length + (latestEval ? 0 : 1)}` : `Q#${history.length + (latestEval ? 0 : 1)}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {lang === 'bn' ? `কঠিনতা: ${formatDifficulty(currentDifficulty, lang)}` : `Difficulty: ${formatDifficulty(currentDifficulty, lang)}`}
              </span>
              {history.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-700 font-semibold">
                    {earnedTotal}/{maxTotal} ({livePct}%)
                  </span>
                  {streak >= 2 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 font-semibold">
                        {lang === 'bn' ? `ধারাবাহিক সঠিক: ${streak}` : `Streak: ${streak}`}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={savingSession || evaluating}
            onClick={() => void handleFinishAndSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {savingSession ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>
              {history.length > 0
                ? lang === 'bn'
                  ? 'শেষ ও সংরক্ষণ করুন'
                  : 'Finish & Save'
                : lang === 'bn'
                  ? 'বের হয়ে যান'
                  : 'Exit'}
            </span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Active Question Stage */}
        {loadingQuestion || !currentQuestion ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <Loader2 className="w-7 h-7 text-blue-700 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              {lang === 'bn'
                ? 'জেমিনি রিয়েল-টাইমে আপনার জন্য নতুন প্রশ্ন তৈরি করছে...'
                : 'Gemini is crafting your next real-time question...'}
            </p>
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'নির্বাচিত চ্যাপ্টার, কমন সোর্স এবং আপনার সাম্প্রতিক দক্ষতা বিশ্লেষণ করা হচ্ছে।'
                : 'Grounded in your selected chapters, common sources, and live performance.'}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {/* Unboxed Question Metadata */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-blue-700">
                  {formatQuestionType(currentQuestion.questionType, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-sans text-slate-700">
                  {currentQuestion.chapterLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {currentQuestion.maxMarks} {lang === 'bn' ? 'নম্বর' : 'pts'}
                </span>
              </div>

              {currentQuestion.hint && !latestEval && (
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-amber-700 hover:text-amber-900 cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>
                    {showHint
                      ? lang === 'bn'
                        ? 'ইঙ্গিত লুকান'
                        : 'Hide Hint'
                      : lang === 'bn'
                        ? 'ইঙ্গিত নিন'
                        : 'Get Hint'}
                  </span>
                </button>
              )}
            </div>

            <h3 className="text-lg font-semibold text-slate-900 leading-relaxed whitespace-pre-wrap">
              {currentQuestion.questionText}
            </h3>

            {showHint && currentQuestion.hint && !latestEval && (
              <div className="px-4 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg leading-relaxed">
                <strong className="font-semibold">
                  {lang === 'bn' ? 'ইঙ্গিত: ' : 'Hint: '}
                </strong>
                {currentQuestion.hint}
              </div>
            )}

            {/* Answer Controls */}
            {currentQuestion.options && currentQuestion.options.length > 0 ? (
              <div className="space-y-2.5">
                {currentQuestion.options.map((opt, idx) => {
                  const picked = userAnswer === opt;
                  const isCorrectOpt =
                    latestEval &&
                    opt.toLowerCase() ===
                      latestEval.evaluation.correctAnswer.toLowerCase();
                  const isWrongPicked =
                    latestEval && picked && !isCorrectOpt;

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(latestEval) || evaluating}
                      onClick={() => setUserAnswer(opt)}
                      className={`w-full text-left px-4 py-3.5 rounded-lg border text-sm transition-colors flex items-center gap-3 ${
                        isCorrectOpt
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold'
                          : isWrongPicked
                            ? 'bg-red-50 border-red-400 text-red-900'
                            : picked
                              ? 'bg-blue-50 border-blue-700 text-blue-950 font-semibold'
                              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                      } ${latestEval ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <span className="font-mono text-xs font-semibold text-slate-500 shrink-0">
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      <span className="flex-1">{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-600">
                    {lang === 'bn' ? 'আপনার উত্তর লিখুন বা মুখে বলুন' : 'Type or dictate your answer'}
                  </label>
                  {!latestEval && (
                    <button
                      type="button"
                      disabled={transcribing || evaluating}
                      onClick={() =>
                        isRecording ? stopRecording() : void startRecording()
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        isRecording
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {transcribing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isRecording ? (
                        <Square className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      <span>
                        {transcribing
                          ? lang === 'bn'
                            ? 'রূপান্তর হচ্ছে...'
                            : 'Transcribing...'
                          : isRecording
                            ? lang === 'bn'
                              ? 'রেকর্ডিং থামান'
                              : 'Stop Voice'
                            : lang === 'bn'
                              ? 'ভয়েস উত্তর'
                              : 'Voice Input'}
                      </span>
                    </button>
                  )}
                </div>

                <textarea
                  rows={5}
                  disabled={Boolean(latestEval) || evaluating}
                  value={userAnswer}
                  onChange={(e) => setUserAnswer(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'এখানে বিস্তারিত উত্তর, সূত্র বা সমাধান লিখুন...'
                      : 'Write your explanation, formula, or step-by-step calculation...'
                  }
                  className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                />
              </div>
            )}

            {/* Submit Answer Action (Before Evaluation) */}
            {!latestEval && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() =>
                    void fetchNextQuestion(
                      currentDifficulty,
                      sessionChaptersPayload,
                      askedTexts,
                      history.length,
                    )
                  }
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {lang === 'bn' ? 'প্রশ্নটি পরিবর্তন করুন' : 'Skip & Generate Another'}
                </button>

                <button
                  type="button"
                  disabled={evaluating || !userAnswer.trim()}
                  onClick={() => void handleEvaluateAnswer()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {evaluating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {lang === 'bn'
                          ? 'জেমিনি মূল্যায়ন করছে...'
                          : 'Gemini is grading...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {lang === 'bn'
                          ? 'উত্তর যাচাই ও ফিডব্যাক নিন'
                          : 'Evaluate & Get Instant Feedback'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* INSTANT REAL-TIME GEMINI FEEDBACK PANEL */}
            {latestEval && (
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    latestEval.evaluation.status === 'correct'
                      ? 'bg-emerald-50/80 border-emerald-200'
                      : latestEval.evaluation.status === 'partial'
                        ? 'bg-amber-50/80 border-amber-200'
                        : 'bg-red-50/80 border-red-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className={`inline-flex items-center gap-2 text-sm font-bold ${
                        latestEval.evaluation.status === 'correct'
                          ? 'text-emerald-800'
                          : latestEval.evaluation.status === 'partial'
                            ? 'text-amber-800'
                            : 'text-red-800'
                      }`}
                    >
                      {latestEval.evaluation.status === 'correct' ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : latestEval.evaluation.status === 'partial' ? (
                        <AlertCircle className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>
                        {latestEval.evaluation.status === 'correct'
                          ? lang === 'bn'
                            ? 'সঠিক উত্তর!'
                            : 'Correct!'
                          : latestEval.evaluation.status === 'partial'
                            ? lang === 'bn'
                              ? 'আংশিক সঠিক'
                              : 'Partially Correct'
                            : lang === 'bn'
                              ? 'সংশোধন প্রয়োজন'
                              : 'Needs Correction'}
                      </span>
                    </div>

                    <span className="text-xs font-mono font-bold text-slate-800 tabular-nums">
                      {latestEval.evaluation.earnedMarks} / {latestEval.evaluation.maxMarks}{' '}
                      {lang === 'bn' ? 'নম্বর' : 'pts'}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {latestEval.evaluation.feedback}
                  </p>

                  {latestEval.keyTakeaway && (
                    <p className="text-xs text-slate-700 pt-1">
                      <strong className="font-semibold text-slate-900">
                        {lang === 'bn' ? 'মূল টিপস: ' : 'Key Takeaway: '}
                      </strong>
                      {latestEval.keyTakeaway}
                    </p>
                  )}
                </div>

                {/* Model Answer Box */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">
                    {lang === 'bn' ? 'আদর্শ উত্তর ও ব্যাখ্যা:' : 'Model Answer & Explanation:'}
                  </p>
                  <p className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                    {latestEval.evaluation.correctAnswer}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onAskAiChat(
                        effectiveSubject.id,
                        selectedChapterIds.length === 1
                          ? selectedChapterIds[0]
                          : undefined,
                        lang === 'bn'
                          ? `এই প্রশ্নটি আমাকে আরও সহজভাবে ধাপে ধাপে বুঝিয়ে দাও:\n"${latestEval.evaluation.questionText}"`
                          : `Please explain this question and concept step by step:\n"${latestEval.evaluation.questionText}"`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'bn'
                        ? 'এআই চ্যাটবক্সে এটি আরও বুঝুন'
                        : 'Ask AI Chat to Explain Deeper'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void fetchNextQuestion(
                        latestEval.nextDifficulty,
                        sessionChaptersPayload,
                        askedTexts,
                        history.length,
                      )
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>
                      {lang === 'bn'
                        ? 'পরবর্তী রিয়েল-টাইম প্রশ্ন'
                        : 'Next Real-Time Question'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- CONFIGURATION VIEW FOR TAKE TEST WITH GEMINI ---
  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const chapterSrcCount = materials.filter((m) =>
    selectedChapterIds.includes(m.chapterId),
  ).length;
  const commonSrcCount = effectiveSubject
    ? materials.filter(
        (m) =>
          m.subjectId === effectiveSubject.id &&
          (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
      ).length
    : 0;

  const styleOptions: Array<{ id: LiveTestStyle; bn: string; en: string }> = [
    { id: 'mixed', bn: 'মিশ্র (MCQ + সংক্ষিপ্ত)', en: 'Mixed Live' },
    { id: 'mcq', bn: 'এমসিকিউ (MCQ)', en: 'MCQ Only' },
    { id: 'written', bn: 'লিখিত ও ব্যাখ্যা', en: 'Written Concepts' },
    { id: 'math_problem', bn: 'গাণিতিক সমস্যা', en: 'Math Problems' },
    { id: 'true_false', bn: 'সত্য / মিথ্যা', en: 'True / False' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {lang === 'bn'
            ? 'টেক টেস্ট উইথ জেমিনি (রিয়েল-টাইম ইন্টারঅ্যাক্টিভ পরীক্ষা)'
            : 'Take Test with Gemini (Real-Time Interactive Testing)'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {lang === 'bn'
            ? 'জেমিনি এপিআই-এর মাধ্যমে প্রতিটি প্রশ্ন রিয়েল-টাইমে তৈরি হবে—উত্তর সাবমিট করার সাথে সাথেই মূল্যায়ন, নম্বর, ইঙ্গিত ও তাৎক্ষণিক ব্যাখ্যা পাবেন।'
            : 'Gemini generates each question live from your study sources, grades every answer in real time, and delivers instant personalized feedback.'}
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Subject & Chapter Scope */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '১. বিষয় নির্বাচন করুন' : '1. Select Subject'}
            </label>
            <select
              value={effectiveSubject?.id || ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSubjectId(nextId);
                setSelectedChapterIds(
                  chapters.filter((c) => c.subjectId === nextId).map((c) => c.id),
                );
              }}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? '২. চ্যাপ্টার নির্বাচন করুন' : '2. Select Chapters'}
              </label>
              {subjectChapters.length > 0 && (
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedChapterIds(subjectChapters.map((c) => c.id))
                    }
                    className="text-blue-700 hover:underline font-medium cursor-pointer"
                  >
                    {lang === 'bn' ? 'সব নির্বাচন' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedChapterIds([])}
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {lang === 'bn' ? 'মুছুন' : 'Clear'}
                  </button>
                </div>
              )}
            </div>

            {subjectChapters.length === 0 ? (
              <div className="p-4 text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                {lang === 'bn'
                  ? 'এই বিষয়ে এখনো কোনো চ্যাপ্টার নেই।'
                  : 'No chapters in this subject yet.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
                {subjectChapters.map((ch) => {
                  const checked = selectedChapterIds.includes(ch.id);
                  const matCount = materials.filter((m) => m.chapterId === ch.id).length;
                  return (
                    <label
                      key={ch.id}
                      className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        checked ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChapter(ch.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-semibold text-blue-700 mr-2">
                            {ch.code}
                          </span>
                          <span className="text-sm font-medium text-slate-900">
                            {ch.name}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                        {matCount} {lang === 'bn' ? 'সোর্স' : 'src'}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            <p className="mt-2 text-xs text-slate-500">
              {chapterSrcCount > 0 || commonSrcCount > 0
                ? lang === 'bn'
                  ? `${chapterSrcCount}টি চ্যাপ্টার সোর্স ও ${commonSrcCount}টি কমন সোর্স থেকে রিয়েল-টাইমে প্রশ্ন তৈরি হবে।`
                  : `Live questions will draw from ${chapterSrcCount} chapter source(s) and ${commonSrcCount} common source(s).`
                : lang === 'bn'
                  ? 'কোনো ফাইল আপলোড না থাকলেও সিলেবাস অনুযায়ী রিয়েল-টাইমে প্রশ্ন তৈরি হবে।'
                  : 'Curriculum-aligned real-time questions will be generated for selected chapters.'}
            </p>
          </div>
        </div>

        {/* Right: Live Test Settings */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '৩. প্রশ্নের ধরন' : '3. Question Style'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {styleOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyle(opt.id)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                    opt.id === 'mixed' ? 'col-span-2' : ''
                  } ${
                    style === opt.id
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {lang === 'bn' ? opt.bn : opt.en}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '৪. কঠিনতার ধরন' : '4. Difficulty Mode'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['adaptive', 'easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficultyMode(d)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                    difficultyMode === d
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {formatDifficulty(d, lang)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'bn' ? 'প্রশ্নের ভাষা' : 'Language'}
            </label>
            <select
              value={examLang}
              onChange={(e) => setExamLang(e.target.value as ExamLanguage)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="bn">বাংলা (Bengali)</option>
              <option value="en">English</option>
              <option value="auto">
                {lang === 'bn' ? 'সোর্স অনুযায়ী' : 'Match Source'}
              </option>
            </select>
          </div>

          <button
            type="button"
            disabled={selectedChapterIds.length === 0 || loadingQuestion}
            onClick={() => void handleStartLiveTest()}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {loadingQuestion ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>
              {lang === 'bn'
                ? 'জেমিনির সাথে রিয়েল-টাইম টেস্ট শুরু করুন'
                : 'Start Live Test with Gemini'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
