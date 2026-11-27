import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Clock,
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Send,
  FileText,
  Mic,
  Square,
  Sliders,
  XCircle,
  AlertCircle,
  Layers,
  Calculator,
  BookOpen,
} from 'lucide-react';
import type {
  Subject,
  Chapter,
  Material,
  ExamAttempt,
  UILanguage,
  ExamType,
  CoreDifficulty,
  Difficulty,
  ExamLanguage,
  ActiveExamSession,
  EvaluatedQuestion,
  GeneratedQuestion,
} from '../types';
import {
  COMMON_CHAPTER_ID,
  saveExamAttemptAndMistakes,
  recordChaptersSrsAfterExam,
} from '../lib/firebase';
import {
  formatDifficulty,
  formatExamType,
  formatQuestionType,
  formatSeconds,
} from '../lib/i18n';
import { ExamResultReport } from './ExamResultReport';

interface Props {
  lang: UILanguage;
  ownerId: string;
  subjects: Subject[];
  chapters: Chapter[];
  materials: Material[];
  attempts: ExamAttempt[];
  preselectedSubjectId: string | null;
  preselectedChapterId: string | null;
  preselectedExamType: ExamType | null;
  externalSession: ActiveExamSession | null;
  onClearExternalSession: () => void;
  onOpenMistakes: () => void;
  onGoToSubjects: () => void;
}

interface CompletedResult {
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
  mistakesSavedCount: number;
}

const TIME_PRESETS_MINS = [10, 20, 30, 45, 60, 90, 120];
const MCQ_COUNT_PRESETS = [50, 55, 60];
const QUIZ_COUNT_PRESETS = [30, 40, 50];
const WRITTEN_SET_PRESETS = [1, 2, 3, 4, 5];
const TF_COUNT_PRESETS = [10, 15, 20];
const ORAL_COUNT_PRESETS = [3, 5, 8];

function formatSetPosition(pos: 'a' | 'b' | 'c' | undefined, lang: UILanguage): string {
  if (!pos) return '';
  if (lang === 'bn') {
    return pos === 'a' ? 'ক' : pos === 'b' ? 'খ' : 'গ';
  }
  return pos;
}

export function ExamSetupAndRunner({
  lang,
  ownerId,
  subjects,
  chapters,
  materials,
  attempts,
  preselectedSubjectId,
  preselectedChapterId,
  preselectedExamType,
  externalSession,
  onClearExternalSession,
  onOpenMistakes,
  onGoToSubjects,
}: Props) {
  // Config state
  const [subjectId, setSubjectId] = useState<string>(
    preselectedSubjectId || subjects[0]?.id || '',
  );
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>(() =>
    preselectedChapterId ? [preselectedChapterId] : [],
  );
  const [examType, setExamType] = useState<ExamType>(preselectedExamType || 'mcq');
  const [questionCount, setQuestionCount] = useState<number>(() => {
    if (preselectedExamType === 'quiz') return 30;
    if (preselectedExamType === 'written') return 6;
    if (preselectedExamType === 'oral') return 5;
    if (preselectedExamType === 'true_false') return 10;
    return 50;
  });
  const [writtenSetCount, setWrittenSetCount] = useState<number>(2);
  const [durationMinutes, setDurationMinutes] = useState<number>(() => {
    if (preselectedExamType === 'quiz') return 35;
    if (preselectedExamType === 'written') return 40;
    if (preselectedExamType === 'oral') return 15;
    if (preselectedExamType === 'true_false') return 12;
    return 50;
  });
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [examLang, setExamLang] = useState<ExamLanguage>(lang === 'bn' ? 'bn' : 'en');

  // Exam runner state
  const [generating, setGenerating] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<ActiveExamSession | null>(externalSession);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [completedResult, setCompletedResult] = useState<CompletedResult | null>(null);

  // Live Adaptive Mode state
  const [adaptiveEvaluated, setAdaptiveEvaluated] = useState<EvaluatedQuestion[]>([]);
  const [adaptiveTrail, setAdaptiveTrail] = useState<
    Array<{ difficulty: CoreDifficulty; status?: 'correct' | 'partial' | 'incorrect' }>
  >([]);
  const [adaptiveStepping, setAdaptiveStepping] = useState(false);
  const [lastAdaptiveFeedback, setLastAdaptiveFeedback] = useState<{
    status: 'correct' | 'partial' | 'incorrect';
    feedback: string;
    earnedMarks: number;
    maxMarks: number;
    nextDifficulty: CoreDifficulty;
  } | null>(null);

  // Speech-to-Text Oral Viva Recorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const remainingRef = useRef(remainingSeconds);
  remainingRef.current = remainingSeconds;
  const adaptiveEvaluatedRef = useRef(adaptiveEvaluated);
  adaptiveEvaluatedRef.current = adaptiveEvaluated;

  // Sync external preselection
  useEffect(() => {
    if (preselectedSubjectId) {
      setSubjectId(preselectedSubjectId);
      if (preselectedChapterId) {
        setSelectedChapterIds([preselectedChapterId]);
      } else {
        const subChs = chapters
          .filter((c) => c.subjectId === preselectedSubjectId)
          .map((c) => c.id);
        setSelectedChapterIds(subChs);
      }
    }
    if (preselectedExamType) {
      setExamType(preselectedExamType);
      if (preselectedExamType === 'mcq') {
        setQuestionCount(50);
        setDurationMinutes(50);
      } else if (preselectedExamType === 'quiz') {
        setQuestionCount(30);
        setDurationMinutes(35);
      } else if (preselectedExamType === 'written') {
        setWrittenSetCount(2);
        setQuestionCount(6);
        setDurationMinutes(40);
      } else if (preselectedExamType === 'oral') {
        setQuestionCount(5);
        setDurationMinutes(15);
      } else {
        setQuestionCount(10);
        setDurationMinutes(12);
      }
    }
  }, [preselectedSubjectId, preselectedChapterId, preselectedExamType, chapters]);

  // Sync external session (Mistake Revision Timed Exam)
  useEffect(() => {
    if (externalSession) {
      setSession(externalSession);
      setAnswers({});
      setCurrentIdx(0);
      setRemainingSeconds(externalSession.allocatedSeconds);
      setCompletedResult(null);
      setConfirmSubmit(false);
      setAdaptiveEvaluated([]);
      setAdaptiveTrail([]);
      setLastAdaptiveFeedback(null);
      setError(null);
      submittedRef.current = false;
    }
  }, [externalSession]);

  // Cleanup microphone stream on unmount
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Live recording seconds counter
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const effectiveSubject =
    subjects.find((s) => s.id === subjectId) || subjects[0] || null;
  const subjectChapters = effectiveSubject
    ? chapters.filter((c) => c.subjectId === effectiveSubject.id)
    : [];

  // Smart recommended starting difficulty based on past accuracy on this subject
  const subjectAttempts = effectiveSubject
    ? attempts.filter((a) => a.subjectId === effectiveSubject.id)
    : [];
  const subjectPastAvg =
    subjectAttempts.length > 0
      ? Math.round(
          subjectAttempts.reduce((sum, a) => sum + a.percentage, 0) /
            subjectAttempts.length,
        )
      : null;
  const recommendedStartDifficulty: CoreDifficulty =
    subjectPastAvg === null
      ? 'medium'
      : subjectPastAvg >= 80
        ? 'hard'
        : subjectPastAvg < 55
          ? 'easy'
          : 'medium';

  useEffect(() => {
    if (!effectiveSubject) return;
    const validIds = new Set(subjectChapters.map((c) => c.id));
    const filtered = selectedChapterIds.filter((id) => validIds.has(id));
    if (filtered.length === 0 && subjectChapters.length > 0) {
      setSelectedChapterIds(subjectChapters.map((c) => c.id));
    }
  }, [effectiveSubject?.id, subjectChapters.length]);

  const handleExamTypeChange = (nextType: ExamType) => {
    setExamType(nextType);
    if (nextType === 'mcq') {
      setQuestionCount(50);
      setDurationMinutes(50);
    } else if (nextType === 'quiz') {
      setQuestionCount(30);
      setDurationMinutes(35);
    } else if (nextType === 'written') {
      setWrittenSetCount(2);
      setQuestionCount(6);
      setDurationMinutes(40);
    } else if (nextType === 'oral') {
      setQuestionCount(5);
      setDurationMinutes(15);
    } else {
      setQuestionCount(10);
      setDurationMinutes(12);
    }
  };

  // --- Speech-to-Text Microphone Controls ---
  const startVoiceRecording = async (questionId: string) => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError(
        lang === 'bn'
          ? 'আপনার ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয়। অনুগ্রহ করে নিচে টাইপ করে উত্তর দিন।'
          : 'Microphone recording is not supported in this browser. You can type your response below.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setMicError(
            lang === 'bn'
              ? 'রেকর্ডিং খুবই ছোট ছিল। অনুগ্রহ করে স্পষ্টভাবে কথা বলুন।'
              : 'Recording was too short. Please speak clearly and try again.',
          );
          return;
        }

        setTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const str = String(reader.result || '');
              resolve(str.includes(',') ? str.split(',')[1] : str);
            };
            reader.onerror = () => reject(new Error('Failed to encode audio.'));
            reader.readAsDataURL(blob);
          });

          const resp = await fetch('/api/transcribe-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base64Audio,
              mimeType,
              language: session?.language || examLang,
            }),
          });

          const data = (await resp.json()) as { transcript?: string; error?: string };
          if (!resp.ok || !data.transcript) {
            throw new Error(data.error || 'Could not transcribe speech.');
          }

          setAnswers((prev) => {
            const existing = (prev[questionId] || '').trim();
            const combined = existing
              ? `${existing} ${data.transcript}`.slice(0, 3900)
              : (data.transcript || '').slice(0, 3900);
            return { ...prev, [questionId]: combined };
          });
        } catch (err) {
          setMicError(err instanceof Error ? err.message : String(err));
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMicError(
        lang === 'bn'
          ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। ব্রাউজার থেকে মাইক্রোফোন অনুমতি দিন অথবা নিচে টাইপ করুন।'
          : 'Microphone access was denied. Allow microphone permission in your browser or type your response below.',
      );
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // --- Finalize & Archive Exam (used for both Fixed Mode & Adaptive Mode completion) ---
  const finalizeAndPersist = useCallback(
    async (
      activeSession: ActiveExamSession,
      evaluatedQuestions: EvaluatedQuestion[],
      overallFeedbackText: string,
      autoSubmitted: boolean,
    ) => {
      const timeSpentSeconds = Math.max(
        1,
        activeSession.allocatedSeconds - remainingRef.current,
      );
      const earnedScore =
        Math.round(
          evaluatedQuestions.reduce((s, q) => s + q.earnedMarks, 0) * 10,
        ) / 10;
      const maxScore = Math.max(
        1,
        Math.round(evaluatedQuestions.reduce((s, q) => s + q.maxMarks, 0) * 10) / 10,
      );
      const percentage = Math.round((earnedScore / maxScore) * 100);
      const mistakesCount = evaluatedQuestions.filter(
        (q) => q.status !== 'correct',
      ).length;

      const finalFeedback = autoSubmitted
        ? `${
            lang === 'bn'
              ? 'নির্ধারিত সময় শেষ হওয়ায় উত্তর স্বয়ংক্রিয়ভাবে জমা হয়েছে। '
              : 'Time expired — exam was automatically submitted. '
          }${overallFeedbackText}`
        : overallFeedbackText;

      await saveExamAttemptAndMistakes(ownerId, {
        subjectId: activeSession.subjectId,
        subjectName: activeSession.subjectName,
        chapterIds: activeSession.chapterIds,
        chapterLabels: activeSession.chapterLabels,
        examType: activeSession.examType,
        difficulty: activeSession.difficulty,
        language: activeSession.language,
        allocatedSeconds: activeSession.allocatedSeconds,
        timeSpentSeconds,
        earnedScore,
        maxScore,
        percentage,
        overallFeedback: finalFeedback,
        questions: evaluatedQuestions,
      });

      // Automatically advance SRS spaced-repetition schedule for all tested chapters!
      const testedChapters = chapters.filter((c) =>
        activeSession.chapterIds.includes(c.id),
      );
      if (testedChapters.length > 0) {
        try {
          await recordChaptersSrsAfterExam(testedChapters, percentage);
        } catch (srsErr) {
          console.error('SRS update warning:', srsErr);
        }
      }

      setCompletedResult({
        subjectName: activeSession.subjectName,
        chapterLabels: activeSession.chapterLabels,
        examType: activeSession.examType,
        difficulty: activeSession.difficulty,
        allocatedSeconds: activeSession.allocatedSeconds,
        timeSpentSeconds,
        earnedScore,
        maxScore,
        percentage,
        overallFeedback: finalFeedback,
        questions: evaluatedQuestions,
        mistakesSavedCount: mistakesCount,
      });

      setSession(null);
      setAdaptiveEvaluated([]);
      setAdaptiveTrail([]);
      setLastAdaptiveFeedback(null);
      onClearExternalSession();
    },
    [ownerId, chapters, lang, onClearExternalSession],
  );

  // --- Submit Standard (Non-Adaptive) or Early-Finish Adaptive Exam ---
  const handleSubmitExam = useCallback(
    async (autoSubmitted = false) => {
      if (!session || submittedRef.current) return;
      stopVoiceRecording();
      submittedRef.current = true;
      setConfirmSubmit(false);
      setEvaluating(true);
      setError(null);

      try {
        // If Adaptive Mode is finishing early / on timer expiry, grade any un-evaluated current question and merge with adaptiveEvaluated
        if (session.isAdaptive) {
          const alreadyDone = adaptiveEvaluatedRef.current;
          const alreadyIds = new Set(alreadyDone.map((q) => q.id));
          const pendingQuestions = session.questions.filter((q) => !alreadyIds.has(q.id));

          let merged = [...alreadyDone];
          let summaryFeedback = '';

          if (pendingQuestions.length > 0) {
            const resp = await fetch('/api/evaluate-exam', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                subjectName: session.subjectName,
                examType: session.examType,
                language: session.language,
                questions: pendingQuestions.map((q) => ({
                  ...q,
                  userAnswer: answersRef.current[q.id] || '',
                })),
              }),
            });
            const data = (await resp.json()) as {
              questions?: EvaluatedQuestion[];
              overallFeedback?: string;
              error?: string;
            };
            if (!resp.ok || !Array.isArray(data.questions)) {
              throw new Error(data.error || 'Failed to evaluate exam.');
            }
            merged = [...merged, ...data.questions];
            summaryFeedback = data.overallFeedback || '';
          }

          if (!summaryFeedback) {
            const rightCnt = merged.filter((q) => q.status === 'correct').length;
            summaryFeedback =
              lang === 'bn'
                ? `অ্যাডাপ্টিভ পরীক্ষা সম্পন্ন হয়েছে। আপনি ${merged.length}টি প্রশ্নের মধ্যে ${rightCnt}টির সঠিক উত্তর দিয়েছেন এবং প্রতিটি উত্তরের ভিত্তিতে প্রশ্নের কঠিনতা স্বয়ংক্রিয়ভাবে সমন্বয় করা হয়েছে।`
                : `Adaptive exam completed. You answered ${rightCnt} of ${merged.length} questions accurately as the AI dynamically adapted difficulty after each step.`;
          }

          await finalizeAndPersist(session, merged, summaryFeedback, autoSubmitted);
          return;
        }

        // Standard fixed-set exam submission
        const resp = await fetch('/api/evaluate-exam', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subjectName: session.subjectName,
            examType: session.examType,
            language: session.language,
            questions: session.questions.map((q) => ({
              ...q,
              userAnswer: answersRef.current[q.id] || '',
            })),
          }),
        });

        const data = (await resp.json()) as {
          overallFeedback?: string;
          questions?: EvaluatedQuestion[];
          error?: string;
        };

        if (!resp.ok || !Array.isArray(data.questions)) {
          throw new Error(data.error || 'Failed to evaluate exam answers.');
        }

        await finalizeAndPersist(
          session,
          data.questions,
          data.overallFeedback || '',
          autoSubmitted,
        );
      } catch (err) {
        submittedRef.current = false;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setEvaluating(false);
      }
    },
    [session, lang, finalizeAndPersist],
  );

  // --- Adaptive Step Handler: Evaluate current Q -> adjust difficulty -> load next tailored Q ---
  const handleAdaptiveNextStep = async () => {
    if (!session || !session.isAdaptive || adaptiveStepping) return;
    stopVoiceRecording();
    const activeQ = session.questions[currentIdx];
    const targetTotal = session.targetQuestionCount || 5;
    const isLastQuestion = currentIdx + 1 >= targetTotal;
    const currentDiff: CoreDifficulty =
      session.currentDifficulty || activeQ.difficultyLevel || 'medium';

    setAdaptiveStepping(true);
    setError(null);
    setMicError(null);

    try {
      const resp = await fetch('/api/next-adaptive-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: session.subjectName,
          subjectCode: session.subjectCode,
          chapters: session.adaptiveChaptersPayload || [],
          examType: session.examType,
          language: session.language,
          currentDifficulty: currentDiff,
          currentQuestion: {
            ...activeQ,
            userAnswer: answers[activeQ.id] || '',
          },
          previousQuestionTexts: session.questions.map((q) => q.questionText),
          needNextQuestion: !isLastQuestion,
          nextQuestionIndex: currentIdx + 1,
        }),
      });

      const data = (await resp.json()) as {
        evaluation?: EvaluatedQuestion;
        nextDifficulty?: CoreDifficulty;
        nextQuestion?: GeneratedQuestion | null;
        error?: string;
      };

      if (!resp.ok || !data.evaluation) {
        throw new Error(data.error || 'Failed to evaluate adaptive step.');
      }

      const updatedEvaluated = [...adaptiveEvaluated, data.evaluation];
      setAdaptiveEvaluated(updatedEvaluated);
      adaptiveEvaluatedRef.current = updatedEvaluated;

      const nextDiff = data.nextDifficulty || currentDiff;

      setAdaptiveTrail((prev) => {
        const nextTrail = [...prev];
        if (nextTrail[currentIdx]) {
          nextTrail[currentIdx] = {
            ...nextTrail[currentIdx],
            status: data.evaluation!.status,
          };
        }
        if (!isLastQuestion && data.nextQuestion) {
          nextTrail.push({ difficulty: nextDiff });
        }
        return nextTrail;
      });

      if (isLastQuestion || !data.nextQuestion) {
        submittedRef.current = true;
        setEvaluating(true);
        const rightCount = updatedEvaluated.filter((q) => q.status === 'correct').length;
        const summary =
          lang === 'bn'
            ? `অ্যাডাপ্টিভ পরীক্ষা সম্পন্ন হয়েছে (${rightCount}/${updatedEvaluated.length} সঠিক)। আপনার উত্তরের মান অনুযায়ী প্রশ্নের কঠিনতা ধাপে ধাপে সমন্বয় করা হয়েছে এবং চ্যাপ্টারের এসআরএস শিডিউল হালনাগাদ হয়েছে।`
            : `Adaptive exam completed (${rightCount}/${updatedEvaluated.length} correct). Difficulty adapted dynamically after every response and your chapter SRS schedule has been updated.`;
        await finalizeAndPersist(session, updatedEvaluated, summary, false);
        setEvaluating(false);
        return;
      }

      setLastAdaptiveFeedback({
        status: data.evaluation.status,
        feedback: data.evaluation.feedback,
        earnedMarks: data.evaluation.earnedMarks,
        maxMarks: data.evaluation.maxMarks,
        nextDifficulty: nextDiff,
      });

      setSession((prev) =>
        prev
          ? {
              ...prev,
              currentDifficulty: nextDiff,
              questions: [...prev.questions, data.nextQuestion!],
            }
          : null,
      );
      setCurrentIdx((i) => i + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdaptiveStepping(false);
    }
  };

  // Live countdown timer
  useEffect(() => {
    if (!session || evaluating) return;
    if (remainingSeconds <= 0) {
      void handleSubmitExam(true);
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, evaluating, remainingSeconds <= 0, handleSubmitExam]);

  // --- Launch Exam ---
  const handleGenerateAndStart = async () => {
    if (!effectiveSubject) return;
    const chosenChapters = subjectChapters.filter((c) =>
      selectedChapterIds.includes(c.id),
    );
    if (chosenChapters.length === 0) {
      setError(
        lang === 'bn'
          ? 'অন্তত একটি চ্যাপ্টার নির্বাচন করুন।'
          : 'Please select at least one chapter.',
      );
      return;
    }

    setGenerating(true);
    setError(null);
    setMicError(null);

    try {
      const commonSubjectMaterials = materials
        .filter(
          (m) =>
            m.subjectId === effectiveSubject.id &&
            (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
        )
        .map((m) => ({
          title: `[Common Subject Source] ${m.title}`,
          extractedText: m.extractedText,
        }));

      const chaptersPayload = chosenChapters.map((ch, idx) => ({
        id: ch.id,
        code: ch.code,
        name: ch.name,
        materials: [
          ...materials
            .filter((m) => m.chapterId === ch.id)
            .map((m) => ({ title: m.title, extractedText: m.extractedText })),
          ...(idx === 0 ? commonSubjectMaterials : []),
        ],
      }));

      const isAdaptive = difficulty === 'adaptive';
      const minModeCount = examType === 'mcq' ? 50 : examType === 'quiz' ? 30 : 1;
      const maxModeCount =
        examType === 'mcq'
          ? 60
          : examType === 'quiz'
            ? 50
            : examType === 'oral'
              ? 15
              : 30;
      const clampedCount = Math.min(Math.max(questionCount, minModeCount), maxModeCount);
      const effectiveQuestionCount =
        examType === 'written' ? writtenSetCount * 3 : clampedCount;

      const resp = await fetch('/api/generate-exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: effectiveSubject.name,
          subjectCode: effectiveSubject.code,
          chapters: chaptersPayload,
          examType,
          questionCount: effectiveQuestionCount,
          writtenSetCount: examType === 'written' ? writtenSetCount : undefined,
          difficulty,
          startingDifficulty: recommendedStartDifficulty,
          language: examLang,
        }),
      });

      const data = (await resp.json()) as {
        questions?: GeneratedQuestion[];
        startingDifficulty?: CoreDifficulty;
        writtenSetCount?: number;
        error?: string;
      };

      if (!resp.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data.error || 'Could not generate exam questions.');
      }

      const allocatedSeconds = Math.max(60, Math.min(durationMinutes * 60, 14400));
      const startDiff = data.startingDifficulty || recommendedStartDifficulty;

      setSession({
        subjectId: effectiveSubject.id,
        subjectCode: effectiveSubject.code,
        subjectName: effectiveSubject.name,
        chapterIds: chosenChapters.map((c) => c.id),
        chapterLabels: chosenChapters.map((c) => `${c.code} — ${c.name}`),
        examType,
        difficulty,
        language: examLang,
        allocatedSeconds,
        questions: data.questions,
        writtenSetCount: examType === 'written' ? data.writtenSetCount || writtenSetCount : undefined,
        isAdaptive,
        targetQuestionCount: effectiveQuestionCount,
        currentDifficulty: startDiff,
        adaptiveChaptersPayload: isAdaptive ? chaptersPayload : undefined,
      });
      setAnswers({});
      setCurrentIdx(0);
      setRemainingSeconds(allocatedSeconds);
      setCompletedResult(null);
      setConfirmSubmit(false);
      setAdaptiveEvaluated([]);
      setAdaptiveTrail(isAdaptive ? [{ difficulty: startDiff }] : []);
      setLastAdaptiveFeedback(null);
      submittedRef.current = false;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  // --- VIEW C: Instant Evaluation Feedback Report ---
  if (completedResult) {
    return (
      <ExamResultReport
        lang={lang}
        subjectName={completedResult.subjectName}
        chapterLabels={completedResult.chapterLabels}
        examType={completedResult.examType}
        difficulty={completedResult.difficulty}
        allocatedSeconds={completedResult.allocatedSeconds}
        timeSpentSeconds={completedResult.timeSpentSeconds}
        earnedScore={completedResult.earnedScore}
        maxScore={completedResult.maxScore}
        percentage={completedResult.percentage}
        overallFeedback={completedResult.overallFeedback}
        questions={completedResult.questions}
        mistakesSavedCount={completedResult.mistakesSavedCount}
        onBack={() => setCompletedResult(null)}
        backLabel={lang === 'bn' ? 'নতুন পরীক্ষা শুরু করুন' : 'Configure Another Exam'}
        onOpenMistakes={onOpenMistakes}
      />
    );
  }

  // --- VIEW B: Live Timed Exam Hall (Fixed, Adaptive, & Oral Viva Speech-to-Text) ---
  if (session) {
    const activeQ = session.questions[currentIdx];
    const totalTarget = session.isAdaptive
      ? session.targetQuestionCount || session.questions.length
      : session.questions.length;
    const answeredCount = session.questions.filter(
      (q) => (answers[q.id] || '').trim().length > 0,
    ).length;
    const isLowTime = remainingSeconds <= 60;
    const currentAnswer = answers[activeQ.id] || '';
    const isVoiceQuestion =
      activeQ.questionType === 'oral' ||
      activeQ.questionType === 'written' ||
      activeQ.questionType === 'short_answer';
    const isOralPrimary = activeQ.questionType === 'oral';

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Compact Sticky Exam Status Bar */}
        <div className="sticky top-2 z-20 bg-white border border-slate-200 rounded-xl px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 truncate">
              {session.subjectName}
            </h1>
            <p className="text-xs text-slate-500">
              {formatExamType(session.examType, lang)}
              {' · '}
              {session.isAdaptive
                ? `${lang === 'bn' ? 'অ্যাডাপ্টিভ' : 'Adaptive'} (${formatDifficulty(
                    session.currentDifficulty || 'medium',
                    lang,
                  )})`
                : formatDifficulty(session.difficulty, lang)}
              {' · '}
              <span className="font-mono tabular-nums">
                {session.isAdaptive
                  ? `${currentIdx + 1}/${totalTarget}`
                  : `${answeredCount}/${totalTarget}`}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`flex items-center gap-2 font-mono text-base font-bold tabular-nums px-3 py-1.5 rounded-lg border ${
                isLowTime
                  ? 'text-red-700 bg-red-50 border-red-200'
                  : 'text-slate-900 bg-slate-50 border-slate-200'
              }`}
              role="timer"
              aria-live="polite"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatSeconds(remainingSeconds)}</span>
              {isLowTime && (
                <span className="text-xs font-sans font-semibold">
                  {lang === 'bn' ? 'কম সময়' : 'Low time'}
                </span>
              )}
            </div>

            {!session.isAdaptive && (
              <button
                type="button"
                disabled={evaluating}
                onClick={() => {
                  if (answeredCount < session.questions.length) {
                    setConfirmSubmit(true);
                  } else {
                    void handleSubmitExam(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {evaluating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {evaluating
                    ? lang === 'bn'
                      ? 'মূল্যায়ন হচ্ছে...'
                      : 'Grading...'
                    : lang === 'bn'
                      ? 'উত্তর জমা দিন'
                      : 'Submit Exam'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Live Adaptive Difficulty Trail & Previous Step Feedback */}
        {session.isAdaptive && (
          <div className="space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <Sliders className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'অ্যাডাপ্টিভ কঠিনতার ধারা:'
                    : 'Live Adaptive Difficulty Progression:'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono">
                {adaptiveTrail.map((step, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="text-slate-400">→</span>}
                    <span
                      className={`font-semibold ${
                        step.status === 'correct'
                          ? 'text-emerald-700'
                          : step.status === 'partial'
                            ? 'text-amber-700'
                            : step.status === 'incorrect'
                              ? 'text-red-700'
                              : 'text-blue-700'
                      }`}
                    >
                      Q{idx + 1}: {formatDifficulty(step.difficulty, lang)}
                      {step.status === 'correct'
                        ? ' ✓'
                        : step.status === 'partial'
                          ? ' ◐'
                          : step.status === 'incorrect'
                            ? ' ✕'
                            : ''}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            {lastAdaptiveFeedback && (
              <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 text-sm space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      lastAdaptiveFeedback.status === 'correct'
                        ? 'text-emerald-700'
                        : lastAdaptiveFeedback.status === 'partial'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {lastAdaptiveFeedback.status === 'correct' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : lastAdaptiveFeedback.status === 'partial' ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>
                      {lang === 'bn' ? 'পূর্ববর্তী প্রশ্নের ফলাফল:' : 'Previous Answer:'}{' '}
                      {lastAdaptiveFeedback.earnedMarks}/{lastAdaptiveFeedback.maxMarks}
                    </span>
                  </span>
                  <span className="text-blue-700 font-mono">
                    {lang === 'bn'
                      ? `পরবর্তী কঠিনতা → ${formatDifficulty(lastAdaptiveFeedback.nextDifficulty, lang)}`
                      : `Adapted next difficulty → ${formatDifficulty(lastAdaptiveFeedback.nextDifficulty, lang)}`}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {lastAdaptiveFeedback.feedback}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Inline Unanswered Confirmation Banner (Non-Adaptive) */}
        {confirmSubmit && !evaluating && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {lang === 'bn'
                  ? `এখনো ${session.questions.length - answeredCount}টি প্রশ্নের উত্তর বাকি আছে। তবুও কি জমা দেবেন?`
                  : `${session.questions.length - answeredCount} question(s) are still unanswered. Submit anyway?`}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleSubmitExam(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                {lang === 'bn' ? 'হ্যাঁ, জমা দিন' : 'Yes, Submit Now'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'bn' ? 'আরও লিখব' : 'Keep Answering'}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Question Navigator Strip (Non-Adaptive only; grouped by Set for Written, compact scrollable for 30-60 MCQ/Quiz) */}
        {!session.isAdaptive && (
          session.examType === 'written' && session.questions.some((q) => typeof q.setNumber === 'number') ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center gap-3">
                {Array.from(
                  new Set(session.questions.map((q) => q.setNumber || 1)),
                ).map((setNum) => {
                  const setIndices = session.questions
                    .map((q, idx) => ({ q, idx }))
                    .filter((item) => (item.q.setNumber || 1) === setNum);
                  return (
                    <div
                      key={setNum}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <span className="text-xs font-semibold text-slate-700 mr-1 whitespace-nowrap">
                        {lang === 'bn' ? `সেট ${setNum}:` : `Set ${setNum}:`}
                      </span>
                      {setIndices.map(({ q, idx }) => {
                        const isAnswered = (answers[q.id] || '').trim().length > 0;
                        const isCurrent = idx === currentIdx;
                        const posLabel = formatSetPosition(q.setPosition, lang) || String(idx + 1);
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => {
                              stopVoiceRecording();
                              setCurrentIdx(idx);
                            }}
                            className={`h-8 px-2.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-blue-700 text-white border-blue-700'
                                : isAnswered
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                            title={
                              q.writtenCategory === 'math_problem'
                                ? lang === 'bn'
                                  ? 'গাণিতিক সমস্যা'
                                  : 'Math Problem'
                                : lang === 'bn'
                                  ? 'সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যা'
                                  : 'Definition, Derivation & Explanation'
                            }
                          >
                            ({posLabel})
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              className={`flex flex-wrap items-center gap-1.5 ${
                session.questions.length > 20
                  ? 'max-h-32 overflow-y-auto bg-white border border-slate-200 rounded-xl p-3'
                  : ''
              }`}
            >
              {session.questions.map((q, i) => {
                const isAnswered = (answers[q.id] || '').trim().length > 0;
                const isCurrent = i === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      stopVoiceRecording();
                      setCurrentIdx(i);
                    }}
                    className={`${
                      session.questions.length > 25 ? 'w-8 h-8' : 'w-10 h-10'
                    } rounded-lg text-xs font-mono font-semibold tabular-nums border transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-blue-700 text-white border-blue-700'
                        : isAnswered
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                    aria-label={`Question ${i + 1}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          )
        )}

        {/* Active Question Stage */}
        {evaluating ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-blue-700 animate-spin mx-auto" />
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn'
                ? 'অটো-গ্রেডিং ও বিস্তারিত ফিডব্যাক তৈরি হচ্ছে...'
                : 'Auto-grading your exam and preparing detailed feedback...'}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'উত্তর মূল্যায়ন, ভুল সংরক্ষণ এবং এসআরএস শিডিউল হালনাগাদ করা হচ্ছে।'
                : 'Scoring responses, saving mistakes, and updating your SRS schedule.'}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            {/* Written Set Header Banner */}
            {typeof activeQ.setNumber === 'number' && (
              <div
                className={`rounded-lg border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold ${
                  activeQ.writtenCategory === 'math_problem'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  {activeQ.writtenCategory === 'math_problem' ? (
                    <Calculator className="w-4 h-4 shrink-0 text-indigo-700" />
                  ) : (
                    <BookOpen className="w-4 h-4 shrink-0 text-amber-700" />
                  )}
                  <span>
                    {lang === 'bn'
                      ? `সেট ${activeQ.setNumber} · প্রশ্ন (${formatSetPosition(activeQ.setPosition, lang)})`
                      : `Set ${activeQ.setNumber} · Part (${formatSetPosition(activeQ.setPosition, lang)})`}
                  </span>
                </div>
                <span>
                  {activeQ.writtenCategory === 'math_problem'
                    ? lang === 'bn'
                      ? 'গাণিতিক সমস্যা (Mathematical Problem)'
                      : 'Mathematical / Numerical Problem'
                    : lang === 'bn'
                      ? 'সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যা'
                      : 'Definition, Derivation & Explanation'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {lang === 'bn'
                    ? `প্রশ্ন ${currentIdx + 1} / ${totalTarget}`
                    : `Question ${currentIdx + 1} of ${totalTarget}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatQuestionType(activeQ.questionType, lang)}</span>
                <span aria-hidden="true">·</span>
                <span>{activeQ.chapterLabel}</span>
                {activeQ.difficultyLevel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-700">
                      {formatDifficulty(activeQ.difficultyLevel, lang)}
                    </span>
                  </>
                )}
              </div>
              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                {activeQ.maxMarks} {lang === 'bn' ? 'নম্বর' : 'pts'}
              </span>
            </div>

            <h2 className="text-lg font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
              {activeQ.questionText}
            </h2>

            {/* MCQ / True-False Options */}
            {activeQ.options.length > 0 ? (
              <div className="space-y-2.5">
                {activeQ.options.map((opt, oIdx) => {
                  const isPicked = currentAnswer === opt;
                  const letter = String.fromCharCode(65 + oIdx);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [activeQ.id]: opt }))
                      }
                      className={`w-full min-h-[48px] px-4 py-3 text-left rounded-lg border transition-colors flex items-start gap-3 cursor-pointer ${
                        isPicked
                          ? 'bg-blue-50 border-blue-600 text-blue-950'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-6 h-6 rounded-md text-xs font-mono font-semibold flex items-center justify-center shrink-0 ${
                          isPicked
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Oral Viva (Speech-to-Text) / Written / Short-Answer Input */
              <div className="space-y-4">
                {isVoiceQuestion && (
                  <div
                    className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
                      isOralPrimary
                        ? 'bg-rose-50/70 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {isOralPrimary
                          ? lang === 'bn'
                            ? 'স্পিচ-টু-টেক্সট মৌখিক উত্তর রেকর্ড করুন'
                            : 'Record Your Spoken Oral Viva Answer'
                          : lang === 'bn'
                            ? 'ভয়েস ডিক্টেশন (ঐচ্ছিক)'
                            : 'Voice Dictation (Optional)'}
                      </p>
                      <p className="text-xs text-slate-600">
                        {isRecording
                          ? lang === 'bn'
                            ? `রেকর্ডিং চলছে (${formatSeconds(recordingSeconds)}) — বলা শেষ হলে "থামান" বাটনে ক্লিক করুন।`
                            : `Recording (${formatSeconds(recordingSeconds)}) — click Stop when finished speaking.`
                          : transcribing
                            ? lang === 'bn'
                              ? 'আপনার কণ্ঠস্বর টেক্সটে রূপান্তর করা হচ্ছে...'
                              : 'Transcribing your spoken response to text...'
                            : lang === 'bn'
                              ? 'মাইক্রোফোনে স্পষ্টভাবে বাংলা বা ইংরেজিতে উত্তর বলুন; স্বয়ংক্রিয়ভাবে নিচে টেক্সট যুক্ত হবে।'
                              : 'Speak your answer clearly in Bengali or English; it will be transcribed below automatically.'}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {!isRecording ? (
                        <button
                          type="button"
                          disabled={transcribing}
                          onClick={() => void startVoiceRecording(activeQ.id)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {transcribing ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Mic className="w-4 h-4" />
                          )}
                          <span>
                            {transcribing
                              ? lang === 'bn'
                                ? 'রূপান্তর হচ্ছে...'
                                : 'Transcribing...'
                              : lang === 'bn'
                                ? 'কথা বলা শুরু করুন'
                                : 'Start Speaking'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopVoiceRecording}
                          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span className="font-mono tabular-nums">
                            {lang === 'bn' ? 'থামান' : 'Stop'} ({formatSeconds(recordingSeconds)})
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {micError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {micError}
                  </p>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-600">
                    {isOralPrimary
                      ? lang === 'bn'
                        ? 'ট্রান্সক্রাইব করা মৌখিক উত্তর (প্রয়োজনে সম্পাদনা করতে পারবেন):'
                        : 'Transcribed Spoken Answer (you may edit if needed):'
                      : activeQ.questionType === 'written'
                        ? lang === 'bn'
                          ? 'আপনার বিস্তারিত লিখিত উত্তর নিচে লিখুন:'
                          : 'Write your detailed response below:'
                        : lang === 'bn'
                          ? 'আপনার সংক্ষিপ্ত উত্তর (১–২ বাক্যে) লিখুন:'
                          : 'Write your concise answer (1–2 sentences):'}
                  </label>
                  <textarea
                    rows={activeQ.questionType === 'short_answer' ? 4 : 7}
                    maxLength={3900}
                    value={currentAnswer}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [activeQ.id]: e.target.value,
                      }))
                    }
                    placeholder={
                      isOralPrimary
                        ? lang === 'bn'
                          ? 'উপরের "কথা বলা শুরু করুন" বাটনে ক্লিক করে উত্তর বলুন অথবা এখানে লিখুন...'
                          : 'Click "Start Speaking" above to dictate your oral answer, or type here...'
                        : lang === 'bn'
                          ? 'এখানে উত্তর লিখুন...'
                          : 'Type your answer here...'
                    }
                    className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                    <span>
                      {currentAnswer.trim()
                        ? `${currentAnswer.trim().split(/\s+/).length} ${
                            lang === 'bn' ? 'শব্দ' : 'words'
                          }`
                        : lang === 'bn'
                          ? '০ শব্দ'
                          : '0 words'}
                    </span>
                    <span>{currentAnswer.length} / 3900</span>
                  </div>
                </div>
              </div>
            )}

            {/* Navigation / Adaptive Next Controls */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
              {session.isAdaptive ? (
                <>
                  <button
                    type="button"
                    disabled={adaptiveStepping || isRecording}
                    onClick={() => void handleSubmitExam(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-40"
                  >
                    {lang === 'bn' ? 'এখনই শেষ ও জমা দিন' : 'End & Submit Early'}
                  </button>

                  <button
                    type="button"
                    disabled={adaptiveStepping || isRecording || transcribing}
                    onClick={() => void handleAdaptiveNextStep()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {adaptiveStepping ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {lang === 'bn'
                            ? 'মূল্যায়ন ও পরবর্তী কঠিনতা নির্ধারণ হচ্ছে...'
                            : 'Grading & adapting next question...'}
                        </span>
                      </>
                    ) : currentIdx + 1 >= totalTarget ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {lang === 'bn'
                            ? 'শেষ উত্তর যাচাই ও ফলাফল দেখুন'
                            : 'Evaluate Final Answer & Finish'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          {lang === 'bn'
                            ? 'যাচাই ও পরবর্তী অ্যাডাপ্টিভ প্রশ্ন'
                            : 'Check & Next Adaptive Question'}
                        </span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={currentIdx === 0 || isRecording}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'পূর্ববর্তী' : 'Previous'}</span>
                  </button>

                  {currentIdx < session.questions.length - 1 ? (
                    <button
                      type="button"
                      disabled={isRecording}
                      onClick={() =>
                        setCurrentIdx((i) =>
                          Math.min(session.questions.length - 1, i + 1),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <span>{lang === 'bn' ? 'পরবর্তী প্রশ্ন' : 'Next Question'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isRecording || transcribing}
                      onClick={() => {
                        if (answeredCount < session.questions.length) {
                          setConfirmSubmit(true);
                        } else {
                          void handleSubmitExam(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {lang === 'bn' ? 'পরীক্ষা শেষ ও জমা দিন' : 'Finish & Submit'}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- VIEW A: Exam Configurator ---
  if (subjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
        <FileText className="w-9 h-9 text-slate-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">
          {lang === 'bn'
            ? 'পরীক্ষা দেওয়ার আগে অন্তত একটি বিষয় ও চ্যাপ্টার যোগ করুন'
            : 'Add at least one subject and chapter before starting an exam'}
        </h2>
        <button
          type="button"
          onClick={onGoToSubjects}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
        >
          {lang === 'bn' ? 'বিষয় ও চ্যাপ্টার যুক্ত করুন' : 'Go to Subjects & Chapters'}
        </button>
      </div>
    );
  }

  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectedMaterialCount = materials.filter((m) =>
    selectedChapterIds.includes(m.chapterId),
  ).length;
  const commonSubjectMaterialCount = effectiveSubject
    ? materials.filter(
        (m) =>
          m.subjectId === effectiveSubject.id &&
          (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
      ).length
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {lang === 'bn'
            ? 'এআই পরীক্ষা, অ্যাডাপ্টিভ কঠিনতা ও মৌখিক (Viva) স্টুডিও'
            : 'AI Exam, Adaptive Difficulty & Oral Viva Studio'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {lang === 'bn'
            ? 'MCQ, ট্রু/ফলস, রিটেন, মিশ্র কুইজ বা স্পিচ-টু-টেক্সট মৌখিক পরীক্ষা দিন—অ্যাডাপ্টিভ মোডে আপনার প্রতিটি উত্তর অনুযায়ী প্রশ্নের কঠিনতা স্বয়ংক্রিয়ভাবে পরিবর্তিত হবে।'
            : 'Choose MCQ, True/False, Written, Quiz, or Speech-to-Text Oral Viva, with real-time AI auto-grading and Adaptive Difficulty.'}
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Subject & Chapters */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '১. বিষয় নির্বাচন করুন' : '1. Select Subject'}
            </label>
            <select
              value={effectiveSubject?.id || ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setSubjectId(nextId);
                const nextChs = chapters
                  .filter((c) => c.subjectId === nextId)
                  .map((c) => c.id);
                setSelectedChapterIds(nextChs);
              }}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
            {subjectPastAvg !== null && (
              <p className="mt-2 text-xs text-slate-600">
                {lang === 'bn'
                  ? `এই বিষয়ে আপনার পূর্বের গড় স্কোর ${subjectPastAvg}% — অ্যাডাপ্টিভ মোড "${formatDifficulty(recommendedStartDifficulty, lang)}" স্তর থেকে শুরু করবে।`
                  : `Your past average in this subject is ${subjectPastAvg}% — Adaptive mode will start at "${formatDifficulty(recommendedStartDifficulty, lang)}".`}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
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
                  ? 'এই বিষয়ে কোনো চ্যাপ্টার নেই। আগে "বিষয় ও চ্যাপ্টার" ট্যাবে গিয়ে চ্যাপ্টার যোগ করুন।'
                  : 'This subject has no chapters yet. Add chapters in the Subjects workspace first.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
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
              {selectedMaterialCount > 0 || commonSubjectMaterialCount > 0
                ? lang === 'bn'
                  ? commonSubjectMaterialCount > 0
                    ? `নির্বাচিত চ্যাপ্টারগুলোতে ${selectedMaterialCount}টি চ্যাপ্টার সোর্স এবং ${commonSubjectMaterialCount}টি সাধারণ/কমন সোর্স পাওয়া গেছে — উভয় থেকেই প্রশ্ন তৈরি হবে।`
                    : `নির্বাচিত চ্যাপ্টারগুলোতে মোট ${selectedMaterialCount}টি আপলোড করা সোর্স ম্যাটেরিয়াল পাওয়া গেছে।`
                  : commonSubjectMaterialCount > 0
                    ? `${selectedMaterialCount} chapter source(s) + ${commonSubjectMaterialCount} common subject source(s) will be used for this exam.`
                    : `${selectedMaterialCount} uploaded source material(s) found in selected chapters.`
                : lang === 'bn'
                  ? 'আপলোড করা সোর্স না থাকায় চ্যাপ্টারের নাম ও সিলেবাস অনুযায়ী প্রশ্ন তৈরি হবে।'
                  : 'No uploaded files yet — curriculum-standard questions will be generated for these chapters.'}
            </p>
          </div>
        </div>

        {/* Right: 5 Exam Modes, Adaptive Difficulty & Timer */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '৩. পরীক্ষার ধরন (মৌখিকসহ ৫টি মোড)' : '3. Exam Format (5 Modes)'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['mcq', 'true_false', 'written', 'quiz', 'oral'] as ExamType[]).map(
                (mode) => {
                  const active = examType === mode;
                  const isOral = mode === 'oral';
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleExamTypeChange(mode)}
                      className={`px-3.5 py-2.5 text-xs font-semibold rounded-lg border text-left transition-colors flex items-center gap-1.5 cursor-pointer ${
                        isOral ? 'col-span-2' : ''
                      } ${
                        active
                          ? isOral
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {isOral && <Mic className="w-3.5 h-3.5 shrink-0" />}
                      <span>{formatExamType(mode, lang)}</span>
                    </button>
                  );
                },
              )}
            </div>
          </div>

          {/* Difficulty including Live AI Adaptive */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn'
                ? '৪. প্রশ্নের কঠিনতা নির্ধারণ'
                : '4. Difficulty Mode'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['adaptive', 'easy', 'medium', 'hard'] as Difficulty[]).map((d) => {
                const active = difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {formatDifficulty(d, lang)}
                  </button>
                );
              })}
            </div>
            {difficulty === 'adaptive' && (
              <p className="mt-1.5 text-xs text-blue-700 leading-relaxed">
                {lang === 'bn'
                  ? 'সঠিক উত্তর দিলে পরবর্তী প্রশ্ন কঠিন হবে, আর ভুল হলে সহজ হয়ে ধাপে ধাপে শেখাবে।'
                  : 'Correct answers step difficulty up; missed answers step down dynamically after each question.'}
              </p>
            )}
          </div>

          {/* Mode-Specific Question Count / Written Set Selector & Language */}
          <div className="space-y-4">
            {examType === 'written' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-700" />
                    <span>
                      {lang === 'bn'
                        ? 'রিটেন সেটের সংখ্যা (১–৫ সেট)'
                        : 'Written Question Sets (1–5 Sets)'}
                    </span>
                  </label>
                  <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                    {lang === 'bn'
                      ? `${writtenSetCount} সেট × ৩ = ${writtenSetCount * 3}টি প্রশ্ন`
                      : `${writtenSetCount} set(s) × 3 = ${writtenSetCount * 3} Qs`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {WRITTEN_SET_PRESETS.map((sets) => (
                    <button
                      key={sets}
                      type="button"
                      onClick={() => {
                        setWrittenSetCount(sets);
                        setQuestionCount(sets * 3);
                        setDurationMinutes(sets * 20);
                      }}
                      className={`py-2 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                        writtenSetCount === sets
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {lang === 'bn' ? `${sets} সেট` : `${sets} Set`}
                    </button>
                  ))}
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 space-y-1 leading-relaxed">
                  <p className="font-semibold text-slate-900">
                    {lang === 'bn'
                      ? 'প্রতিটি রিটেন সেটের নির্ধারিত কাঠামো (৩টি প্রশ্ন):'
                      : 'Structured Blueprint per Written Set (3 Questions):'}
                  </p>
                  <p>
                    {lang === 'bn'
                      ? '• প্রশ্ন (ক) ও (খ): সংজ্ঞা, প্রতিপাদন ও ব্যাখ্যার সমন্বয়'
                      : '• Parts (a) & (b): Definition, Derivation & Conceptual Explanation'}
                  </p>
                  <p>
                    {lang === 'bn'
                      ? '• প্রশ্ন (গ): সরাসরি গাণিতিক সমস্যা সমাধান'
                      : '• Part (c): Mathematical / Numerical Problem Solving'}
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    {examType === 'mcq'
                      ? lang === 'bn'
                        ? 'এমসিকিউ প্রশ্নের সংখ্যা (৫০–৬০টি)'
                        : 'MCQ Question Count (50–60)'
                      : examType === 'quiz'
                        ? lang === 'bn'
                          ? 'কুইজ প্রশ্নের সংখ্যা (৩০–৫০টি)'
                          : 'Quiz Question Count (30–50)'
                        : lang === 'bn'
                          ? 'প্রশ্নের সংখ্যা'
                          : 'Question Count'}
                  </label>
                  <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                    {questionCount} {lang === 'bn' ? 'টি' : 'Qs'}
                  </span>
                </div>
                {(() => {
                  const presets =
                    examType === 'mcq'
                      ? MCQ_COUNT_PRESETS
                      : examType === 'quiz'
                        ? QUIZ_COUNT_PRESETS
                        : examType === 'oral'
                          ? ORAL_COUNT_PRESETS
                          : TF_COUNT_PRESETS;
                  const minCnt = examType === 'mcq' ? 50 : examType === 'quiz' ? 30 : 1;
                  const maxCnt =
                    examType === 'mcq'
                      ? 60
                      : examType === 'quiz'
                        ? 50
                        : examType === 'oral'
                          ? 15
                          : 30;
                  return (
                    <div className="flex items-center gap-1.5">
                      {presets.map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setQuestionCount(cnt)}
                          className={`flex-1 py-2 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                            questionCount === cnt
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                      <input
                        type="number"
                        min={minCnt}
                        max={maxCnt}
                        value={questionCount}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          if (!Number.isNaN(raw)) {
                            setQuestionCount(Math.min(raw, maxCnt));
                          }
                        }}
                        onBlur={() =>
                          setQuestionCount((prev) =>
                            Math.min(Math.max(prev || minCnt, minCnt), maxCnt),
                          )
                        }
                        aria-label="Custom question count"
                        className="w-16 px-2 py-2 text-xs font-mono text-center bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  );
                })()}
              </div>
            )}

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
          </div>

          {/* Dedicated Exam Timer */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                {lang === 'bn' ? 'বরাদ্দ সময় (মিনিট)' : 'Allocated Time (Min)'}
              </label>
              <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                {durationMinutes}m
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TIME_PRESETS_MINS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMinutes(m)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-lg border cursor-pointer ${
                    durationMinutes === m
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m}m
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={240}
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(
                    Math.min(Math.max(Number(e.target.value) || 1, 1), 240),
                  )
                }
                aria-label="Custom minutes"
                className="w-14 px-2 py-1 text-xs font-mono text-center bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={generating || selectedChapterIds.length === 0}
            onClick={() => void handleGenerateAndStart()}
            className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-50 transition-colors cursor-pointer ${
              examType === 'oral'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-blue-700 hover:bg-blue-800'
            }`}
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {examType === 'written'
                    ? lang === 'bn'
                      ? `${writtenSetCount}টি রিটেন সেট (${writtenSetCount * 3} প্রশ্ন) তৈরি হচ্ছে...`
                      : `Generating ${writtenSetCount} Written Set(s) (${writtenSetCount * 3} Qs)...`
                    : questionCount >= 30 && difficulty !== 'adaptive'
                      ? lang === 'bn'
                        ? `${questionCount}টি প্রশ্ন সমান্তরালে তৈরি হচ্ছে...`
                        : `Generating ${questionCount} questions in parallel...`
                      : lang === 'bn'
                        ? 'প্রশ্ন তৈরি হচ্ছে...'
                        : 'Preparing Exam...'}
                </span>
              </>
            ) : (
              <>
                {examType === 'oral' ? (
                  <Mic className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>
                  {examType === 'oral'
                    ? lang === 'bn'
                      ? 'মৌখিক পরীক্ষা শুরু করুন'
                      : 'Start Oral Viva Exam'
                    : examType === 'written'
                      ? lang === 'bn'
                        ? `${writtenSetCount} সেট রিটেন পরীক্ষা শুরু করুন`
                        : `Start ${writtenSetCount}-Set Written Exam`
                      : difficulty === 'adaptive'
                        ? lang === 'bn'
                          ? 'অ্যাডাপ্টিভ পরীক্ষা শুরু করুন'
                          : 'Start Adaptive Exam'
                        : lang === 'bn'
                          ? `${questionCount}টি প্রশ্নের পরীক্ষা শুরু করুন`
                          : `Generate & Start ${questionCount}-Q Exam`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
