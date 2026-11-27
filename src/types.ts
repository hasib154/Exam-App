import type { Timestamp } from 'firebase/firestore';

export type UILanguage = 'bn' | 'en';
export type SubjectColor =
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'violet'
  | 'teal'
  | 'orange';

export type ExamType = 'mcq' | 'true_false' | 'written' | 'quiz' | 'oral';
export type QuestionType = 'mcq' | 'true_false' | 'written' | 'short_answer' | 'oral';
export type CoreDifficulty = 'easy' | 'medium' | 'hard';
export type Difficulty = CoreDifficulty | 'adaptive';
export type ExamLanguage = 'bn' | 'en' | 'auto';
export type MaterialSourceType = 'pdf' | 'image' | 'text' | 'note';
export type MaterialScope = 'chapter' | 'common';
export type EvaluationStatus = 'correct' | 'partial' | 'incorrect';
export type MistakeStatus = 'needs_review' | 'mastered';
export type SrsQuality = 'again' | 'good' | 'easy';
export type MistakeRecallGrade = 'again' | 'hard' | 'good' | 'easy';
export type WrittenCategory = 'definition_derivation_explanation' | 'math_problem';
export type WrittenSetPosition = 'a' | 'b' | 'c';

export interface Subject {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  description: string;
  color?: SubjectColor;
  sortOrder?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Chapter {
  id: string;
  ownerId: string;
  subjectId: string;
  name: string;
  code: string;
  description: string;
  color?: SubjectColor;
  sortOrder?: number;
  srsLevel?: number;
  srsIntervalDays?: number;
  nextReviewAtMs?: number;
  reviewCount?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Material {
  id: string;
  ownerId: string;
  subjectId: string;
  chapterId: string;
  scope?: MaterialScope;
  title: string;
  sourceType: MaterialSourceType;
  fileName: string;
  fileSizeBytes: number;
  summary: string;
  extractedText: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GeneratedQuestion {
  id: string;
  questionType: QuestionType;
  chapterLabel: string;
  questionText: string;
  options: string[];
  correctAnswer: string;
  rubric: string;
  explanation: string;
  maxMarks: number;
  difficultyLevel?: CoreDifficulty;
  setNumber?: number;
  setPosition?: WrittenSetPosition;
  writtenCategory?: WrittenCategory;
}

export interface EvaluatedQuestion {
  id: string;
  questionType: QuestionType;
  chapterLabel: string;
  questionText: string;
  options: string[];
  userAnswer: string;
  correctAnswer: string;
  explanation: string;
  feedback: string;
  maxMarks: number;
  earnedMarks: number;
  status: EvaluationStatus;
  setNumber?: number;
  setPosition?: WrittenSetPosition;
  writtenCategory?: WrittenCategory;
}

export interface ExamAttempt {
  id: string;
  ownerId: string;
  subjectId: string;
  subjectName: string;
  chapterIds: string[];
  chapterLabels: string[];
  examType: ExamType;
  difficulty: Difficulty;
  language: ExamLanguage;
  allocatedSeconds: number;
  timeSpentSeconds: number;
  totalQuestions: number;
  earnedScore: number;
  maxScore: number;
  percentage: number;
  overallFeedback: string;
  status: 'completed';
  questions: EvaluatedQuestion[];
  createdAt: Timestamp | null;
}

export interface Mistake {
  id: string;
  ownerId: string;
  attemptId: string;
  subjectId: string;
  subjectName: string;
  chapterLabel: string;
  questionType: QuestionType;
  questionText: string;
  options: string[];
  userAnswer: string;
  correctAnswer: string;
  explanation: string;
  status: MistakeStatus;
  reviewCount: number;
  masteryScore?: number;
  srsIntervalDays?: number;
  srsEaseFactor?: number;
  srsStreak?: number;
  lastReviewedAtMs?: number;
  nextReviewAtMs?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AdaptiveChapterPayload {
  id: string;
  code: string;
  name: string;
  materials: Array<{ title: string; extractedText: string }>;
}

export interface ActiveExamSession {
  subjectId: string;
  subjectCode?: string;
  subjectName: string;
  chapterIds: string[];
  chapterLabels: string[];
  examType: ExamType;
  difficulty: Difficulty;
  language: ExamLanguage;
  allocatedSeconds: number;
  questions: GeneratedQuestion[];
  writtenSetCount?: number;
  // Adaptive-mode metadata
  isAdaptive?: boolean;
  targetQuestionCount?: number;
  currentDifficulty?: CoreDifficulty;
  adaptiveChaptersPayload?: AdaptiveChapterPayload[];
}
