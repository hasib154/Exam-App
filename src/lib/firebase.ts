import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  where,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  Subject,
  Chapter,
  Material,
  ExamAttempt,
  Mistake,
  MaterialSourceType,
  MaterialScope,
  EvaluatedQuestion,
  ExamType,
  Difficulty,
  ExamLanguage,
  SubjectColor,
  SrsQuality,
  MistakeRecallGrade,
} from '../types';
import { computeNextSrs, computeMistakeSrsEvaluation } from './colors';

export const COMMON_CHAPTER_ID = '__common__';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate Connection to Firestore on boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function generateSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clamp(str: string, max: number): string {
  return str.trim().slice(0, max);
}

// --- Real-time Subscriptions (Owner-Scoped) ---

export function subscribeSubjects(
  ownerId: string,
  onData: (items: Subject[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'subjects'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }))
        .sort((a, b) => {
          const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
          const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
          if (orderA !== orderB) return orderA - orderB;
          return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
        });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'subjects');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeChapters(
  ownerId: string,
  onData: (items: Chapter[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'chapters'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Chapter, 'id'>) }))
        .sort((a, b) => {
          const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
          const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
          if (orderA !== orderB) return orderA - orderB;
          return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
        });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'chapters');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeMaterials(
  ownerId: string,
  onData: (items: Material[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'materials'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Material, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'materials');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeExamAttempts(
  ownerId: string,
  onData: (items: ExamAttempt[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'examAttempts'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamAttempt, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'examAttempts');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export function subscribeMistakes(
  ownerId: string,
  onData: (items: Mistake[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'mistakes'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Mistake, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'mistakes');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

// --- CRUD & SRS Mutations (Synchronized with firebase-blueprint.json & firestore.rules) ---

export async function createSubject(
  ownerId: string,
  input: {
    name: string;
    code: string;
    description?: string;
    color?: SubjectColor;
    sortOrder?: number;
  },
): Promise<string> {
  const id = generateSafeId('sub');
  const path = `subjects/${id}`;
  try {
    await setDoc(doc(db, 'subjects', id), {
      ownerId,
      name: clamp(input.name, 120),
      code: clamp(input.code, 32),
      description: clamp(input.description || '', 300),
      color: input.color || 'indigo',
      sortOrder: Math.min(Math.max(Math.floor(input.sortOrder ?? 0), 0), 10000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSubject(
  subjectId: string,
  input: { name: string; code: string; description?: string; color?: SubjectColor },
): Promise<void> {
  const path = `subjects/${subjectId}`;
  try {
    await updateDoc(doc(db, 'subjects', subjectId), {
      name: clamp(input.name, 120),
      code: clamp(input.code, 32),
      description: clamp(input.description || '', 300),
      ...(input.color ? { color: input.color } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSubjectColor(
  subjectId: string,
  color: SubjectColor,
): Promise<void> {
  const path = `subjects/${subjectId}`;
  try {
    await updateDoc(doc(db, 'subjects', subjectId), {
      color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderSubjects(orderedIds: string[]): Promise<void> {
  try {
    for (let i = 0; i < orderedIds.length; i++) {
      await updateDoc(doc(db, 'subjects', orderedIds[i]), {
        sortOrder: i,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'subjects');
  }
}

export async function deleteSubjectCascade(
  subjectId: string,
  chapters: Chapter[],
  materials: Material[],
): Promise<void> {
  try {
    const childMats = materials.filter((m) => m.subjectId === subjectId);
    for (const m of childMats) {
      await deleteDoc(doc(db, 'materials', m.id));
    }
    const childChapters = chapters.filter((c) => c.subjectId === subjectId);
    for (const c of childChapters) {
      await deleteDoc(doc(db, 'chapters', c.id));
    }
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `subjects/${subjectId}`);
  }
}

export async function createChapter(
  ownerId: string,
  subjectId: string,
  input: {
    name: string;
    code: string;
    description?: string;
    color?: SubjectColor;
    sortOrder?: number;
  },
): Promise<string> {
  const id = generateSafeId('ch');
  const path = `chapters/${id}`;
  try {
    await setDoc(doc(db, 'chapters', id), {
      ownerId,
      subjectId,
      name: clamp(input.name, 160),
      code: clamp(input.code, 32),
      description: clamp(input.description || '', 400),
      color: input.color || 'indigo',
      sortOrder: Math.min(Math.max(Math.floor(input.sortOrder ?? 0), 0), 10000),
      srsLevel: 0,
      srsIntervalDays: 1,
      nextReviewAtMs: Date.now(),
      reviewCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reorderChapters(orderedIds: string[]): Promise<void> {
  try {
    for (let i = 0; i < orderedIds.length; i++) {
      await updateDoc(doc(db, 'chapters', orderedIds[i]), {
        sortOrder: i,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'chapters');
  }
}

export async function updateChapter(
  chapterId: string,
  input: { name: string; code: string; description?: string; color?: SubjectColor },
): Promise<void> {
  const path = `chapters/${chapterId}`;
  try {
    await updateDoc(doc(db, 'chapters', chapterId), {
      name: clamp(input.name, 160),
      code: clamp(input.code, 32),
      description: clamp(input.description || '', 400),
      ...(input.color ? { color: input.color } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateChapterColor(
  chapterId: string,
  color: SubjectColor,
): Promise<void> {
  const path = `chapters/${chapterId}`;
  try {
    await updateDoc(doc(db, 'chapters', chapterId), {
      color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordChapterSrsReview(
  chapter: Chapter,
  quality: SrsQuality,
): Promise<void> {
  const path = `chapters/${chapter.id}`;
  const currentLevel = chapter.srsLevel ?? 0;
  const currentReviews = chapter.reviewCount ?? 0;
  const next = computeNextSrs(currentLevel, quality);
  try {
    await updateDoc(doc(db, 'chapters', chapter.id), {
      srsLevel: next.srsLevel,
      srsIntervalDays: next.srsIntervalDays,
      nextReviewAtMs: next.nextReviewAtMs,
      reviewCount: Math.min(currentReviews + 1, 10000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordChaptersSrsAfterExam(
  chaptersToUpdate: Chapter[],
  percentage: number,
): Promise<void> {
  const quality: SrsQuality =
    percentage >= 85 ? 'easy' : percentage >= 60 ? 'good' : 'again';
  for (const ch of chaptersToUpdate) {
    await recordChapterSrsReview(ch, quality);
  }
}

export async function deleteChapterCascade(
  chapterId: string,
  materials: Material[],
): Promise<void> {
  try {
    const childMats = materials.filter((m) => m.chapterId === chapterId);
    for (const m of childMats) {
      await deleteDoc(doc(db, 'materials', m.id));
    }
    await deleteDoc(doc(db, 'chapters', chapterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chapters/${chapterId}`);
  }
}

export async function createMaterial(
  ownerId: string,
  subjectId: string,
  chapterId: string,
  input: {
    title: string;
    sourceType: MaterialSourceType;
    fileName: string;
    fileSizeBytes: number;
    summary: string;
    extractedText: string;
    scope?: MaterialScope;
  },
): Promise<string> {
  const id = generateSafeId('mat');
  const path = `materials/${id}`;
  const resolvedScope: MaterialScope =
    input.scope || (chapterId === COMMON_CHAPTER_ID ? 'common' : 'chapter');
  try {
    await setDoc(doc(db, 'materials', id), {
      ownerId,
      subjectId,
      chapterId,
      scope: resolvedScope,
      title: clamp(input.title, 180),
      sourceType: input.sourceType,
      fileName: clamp(input.fileName, 180),
      fileSizeBytes: Math.min(Math.max(Math.floor(input.fileSizeBytes || 0), 0), 20971520),
      summary: clamp(input.summary, 1500),
      extractedText: clamp(input.extractedText, 60000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMaterial(materialId: string): Promise<void> {
  const path = `materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveExamAttemptAndMistakes(
  ownerId: string,
  payload: {
    subjectId: string;
    subjectName: string;
    chapterIds: string[];
    chapterLabels: string[];
    examType: ExamType;
    difficulty: Difficulty;
    language: ExamLanguage;
    allocatedSeconds: number;
    timeSpentSeconds: number;
    earnedScore: number;
    maxScore: number;
    percentage: number;
    overallFeedback: string;
    questions: EvaluatedQuestion[];
  },
): Promise<string> {
  const attemptId = generateSafeId('att');
  const attemptPath = `examAttempts/${attemptId}`;

  const safeQuestions = payload.questions.slice(0, 70).map((q) => ({
    id: clamp(q.id, 64),
    questionType: q.questionType,
    chapterLabel: clamp(q.chapterLabel, 190),
    questionText: clamp(q.questionText, 1900),
    options: (q.options || []).slice(0, 6).map((o) => clamp(o, 300)),
    userAnswer: clamp(q.userAnswer || '', 3900),
    correctAnswer: clamp(q.correctAnswer, 3900),
    explanation: clamp(q.explanation || '', 3800),
    feedback: clamp(q.feedback || '', 3800),
    maxMarks: q.maxMarks,
    earnedMarks: q.earnedMarks,
    status: q.status,
    ...(typeof q.setNumber === 'number' ? { setNumber: q.setNumber } : {}),
    ...(q.setPosition ? { setPosition: q.setPosition } : {}),
    ...(q.writtenCategory ? { writtenCategory: q.writtenCategory } : {}),
  }));

  try {
    await setDoc(doc(db, 'examAttempts', attemptId), {
      ownerId,
      subjectId: payload.subjectId,
      subjectName: clamp(payload.subjectName, 120),
      chapterIds: payload.chapterIds.slice(0, 30),
      chapterLabels: payload.chapterLabels.slice(0, 30).map((l) => clamp(l, 200)),
      examType: payload.examType,
      difficulty: payload.difficulty,
      language: payload.language,
      allocatedSeconds: Math.min(Math.max(Math.round(payload.allocatedSeconds), 30), 14400),
      timeSpentSeconds: Math.min(Math.max(Math.round(payload.timeSpentSeconds), 0), 14400),
      totalQuestions: safeQuestions.length,
      earnedScore: Math.min(Math.max(payload.earnedScore, 0), 1000),
      maxScore: Math.min(Math.max(payload.maxScore, 1), 1000),
      percentage: Math.min(Math.max(Math.round(payload.percentage), 0), 100),
      overallFeedback: clamp(payload.overallFeedback || '', 3000),
      status: 'completed',
      questions: safeQuestions,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, attemptPath);
  }

  const wrongOrPartial = safeQuestions.filter((q) => q.status !== 'correct');
  const oneDayMs = 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  for (const q of wrongOrPartial) {
    const mistakeId = generateSafeId('mis');
    const mistakePath = `mistakes/${mistakeId}`;
    const initialMastery = q.status === 'partial' ? 35 : 15;
    try {
      await setDoc(doc(db, 'mistakes', mistakeId), {
        ownerId,
        attemptId,
        subjectId: payload.subjectId,
        subjectName: clamp(payload.subjectName, 120),
        chapterLabel: clamp(q.chapterLabel, 200),
        questionType: q.questionType,
        questionText: clamp(q.questionText, 2000),
        options: q.options.slice(0, 6),
        userAnswer: clamp(q.userAnswer || '', 4000),
        correctAnswer: clamp(q.correctAnswer, 4000),
        explanation: clamp(q.feedback || q.explanation || '', 4000),
        status: 'needs_review',
        reviewCount: 0,
        masteryScore: initialMastery,
        srsIntervalDays: 1,
        srsEaseFactor: 2.5,
        srsStreak: 0,
        lastReviewedAtMs: nowMs,
        nextReviewAtMs: nowMs + oneDayMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, mistakePath);
    }
  }

  return attemptId;
}

export async function deleteExamAttempt(attemptId: string): Promise<void> {
  const path = `examAttempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, 'examAttempts', attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function evaluateMistakeSrs(
  mistake: Mistake,
  grade: MistakeRecallGrade,
): Promise<void> {
  const path = `mistakes/${mistake.id}`;
  const next = computeMistakeSrsEvaluation(mistake, grade);
  try {
    await updateDoc(doc(db, 'mistakes', mistake.id), {
      status: next.status,
      reviewCount: next.reviewCount,
      masteryScore: next.masteryScore,
      srsIntervalDays: next.srsIntervalDays,
      srsEaseFactor: next.srsEaseFactor,
      srsStreak: next.srsStreak,
      lastReviewedAtMs: next.lastReviewedAtMs,
      nextReviewAtMs: next.nextReviewAtMs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementMistakeReview(mistake: Mistake): Promise<void> {
  await evaluateMistakeSrs(mistake, 'good');
}

export async function markMistakeMastered(mistake: Mistake): Promise<void> {
  if (mistake.status === 'mastered' && (mistake.masteryScore ?? 0) >= 100) return;
  const path = `mistakes/${mistake.id}`;
  const nowMs = Date.now();
  const nextInterval = Math.max(30, mistake.srsIntervalDays ?? 30);
  try {
    await updateDoc(doc(db, 'mistakes', mistake.id), {
      status: 'mastered',
      reviewCount: Math.min((mistake.reviewCount || 0) + 1, 1000),
      masteryScore: 100,
      srsIntervalDays: Math.min(365, nextInterval),
      srsEaseFactor: Math.max(1.3, Math.min(3.0, mistake.srsEaseFactor ?? 2.6)),
      srsStreak: Math.min(1000, (mistake.srsStreak ?? 0) + 1),
      lastReviewedAtMs: nowMs,
      nextReviewAtMs: nowMs + nextInterval * 24 * 60 * 60 * 1000,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMistake(mistakeId: string): Promise<void> {
  const path = `mistakes/${mistakeId}`;
  try {
    await deleteDoc(doc(db, 'mistakes', mistakeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
