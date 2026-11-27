import type { UILanguage, ExamType, Difficulty, QuestionType, SubjectColor } from '../types';

export const STARTER_SUBJECTS: Array<{
  color: SubjectColor;
  bn: { name: string; code: string; description: string; chapters: Array<{ code: string; name: string }> };
  en: { name: string; code: string; description: string; chapters: Array<{ code: string; name: string }> };
}> = [
  {
    color: 'indigo',
    bn: {
      name: 'পদার্থবিজ্ঞান',
      code: 'PHY-101',
      description: 'বলবিদ্যা, তরঙ্গ, তাপগতিবিদ্যা ও তড়িৎচৌম্বকত্ব',
      chapters: [
        { code: 'PHY-01', name: 'ভৌত জগৎ ও পরিমাপ' },
        { code: 'PHY-02', name: 'ভেক্টর ও গতিবিদ্যা' },
      ],
    },
    en: {
      name: 'Physics',
      code: 'PHY-101',
      description: 'Mechanics, waves, thermodynamics, and electromagnetism',
      chapters: [
        { code: 'PHY-01', name: 'Physical World & Measurement' },
        { code: 'PHY-02', name: 'Vectors & Kinematics' },
      ],
    },
  },
  {
    color: 'emerald',
    bn: {
      name: 'রসায়ন',
      code: 'CHE-102',
      description: 'গুণগত ও পরিমাণগত রসায়ন, জৈব যৌগ ও রাসায়নিক বন্ধন',
      chapters: [
        { code: 'CHE-01', name: 'গুণগত রসায়ন ও পরমাণুর গঠন' },
        { code: 'CHE-02', name: 'মৌলের পর্যায়বৃত্ত ধর্ম ও রাসায়নিক বন্ধন' },
      ],
    },
    en: {
      name: 'Chemistry',
      code: 'CHE-102',
      description: 'Atomic structure, bonding, stoichiometry, and organic chemistry',
      chapters: [
        { code: 'CHE-01', name: 'Atomic Structure & Qualitative Chemistry' },
        { code: 'CHE-02', name: 'Periodic Trends & Chemical Bonding' },
      ],
    },
  },
  {
    color: 'amber',
    bn: {
      name: 'উচ্চতর গণিত',
      code: 'MAT-103',
      description: 'ম্যাট্রিক্স, ক্যালকুলাস, ত্রিকোণমিতি ও স্থানাঙ্ক জ্যামিতি',
      chapters: [
        { code: 'MAT-01', name: 'ম্যাট্রিক্স ও নির্ণায়ক' },
        { code: 'MAT-02', name: 'অন্তরীকরণ ও যোগজীকরণ' },
      ],
    },
    en: {
      name: 'Higher Mathematics',
      code: 'MAT-103',
      description: 'Matrices, calculus, trigonometry, and coordinate geometry',
      chapters: [
        { code: 'MAT-01', name: 'Matrices & Determinants' },
        { code: 'MAT-02', name: 'Differentiation & Integration' },
      ],
    },
  },
  {
    color: 'teal',
    bn: {
      name: 'জীববিজ্ঞান',
      code: 'BIO-104',
      description: 'কোষবিদ্যা, জিনতত্ত্ব, উদ্ভিদ ও প্রাণীর শারীরতত্ত্ব',
      chapters: [
        { code: 'BIO-01', name: 'কোষ ও এর গঠন' },
        { code: 'BIO-02', name: 'কোষ বিভাজন ও জিনতত্ত্ব' },
      ],
    },
    en: {
      name: 'Biology',
      code: 'BIO-104',
      description: 'Cell biology, genetics, and human & plant physiology',
      chapters: [
        { code: 'BIO-01', name: 'Cell Structure & Organelles' },
        { code: 'BIO-02', name: 'Cell Division & Genetics' },
      ],
    },
  },
  {
    color: 'sky',
    bn: {
      name: 'তথ্য ও যোগাযোগ প্রযুক্তি',
      code: 'ICT-105',
      description: 'সংখ্যা পদ্ধতি, ডিজিটাল ডিভাইস, ওয়েব ডিজাইন ও প্রোগ্রামিং',
      chapters: [
        { code: 'ICT-01', name: 'সংখ্যা পদ্ধতি ও লজিক গেট' },
        { code: 'ICT-02', name: 'প্রোগ্রামিং ও ডেটাবেস ম্যানেজমেন্ট' },
      ],
    },
    en: {
      name: 'Information & Communication Tech',
      code: 'ICT-105',
      description: 'Number systems, logic gates, web architecture, and databases',
      chapters: [
        { code: 'ICT-01', name: 'Number Systems & Logic Gates' },
        { code: 'ICT-02', name: 'Programming & Database Systems' },
      ],
    },
  },
  {
    color: 'rose',
    bn: {
      name: 'ইংরেজি',
      code: 'ENG-106',
      description: 'কম্প্রিহেনশন, গ্রামার, প্রবন্ধ ও বিশ্লেষণমূলক লেখা',
      chapters: [
        { code: 'ENG-01', name: 'Grammar & Sentence Transformation' },
        { code: 'ENG-02', name: 'Reading Comprehension & Analytical Writing' },
      ],
    },
    en: {
      name: 'English',
      code: 'ENG-106',
      description: 'Grammar, critical reading comprehension, and structured writing',
      chapters: [
        { code: 'ENG-01', name: 'Grammar & Sentence Transformation' },
        { code: 'ENG-02', name: 'Reading Comprehension & Analytical Writing' },
      ],
    },
  },
];

export function formatExamType(type: ExamType, lang: UILanguage): string {
  const map: Record<ExamType, { bn: string; en: string }> = {
    mcq: { bn: 'মাল্টিপল চয়েস (MCQ)', en: 'Multiple Choice (MCQ)' },
    true_false: { bn: 'ট্রু / ফলস', en: 'True / False' },
    written: { bn: 'রিটেন পরীক্ষা', en: 'Written Exam' },
    quiz: { bn: 'মিশ্র কুইজ', en: 'Mixed Quiz' },
    oral: { bn: 'মৌখিক পরীক্ষা (Viva)', en: 'Oral Viva (Speech)' },
  };
  return map[type][lang];
}

export function formatQuestionType(type: QuestionType, lang: UILanguage): string {
  const map: Record<QuestionType, { bn: string; en: string }> = {
    mcq: { bn: 'MCQ', en: 'MCQ' },
    true_false: { bn: 'ট্রু / ফলস', en: 'True / False' },
    written: { bn: 'রিটেন', en: 'Written' },
    short_answer: { bn: 'সংক্ষিপ্ত উত্তর', en: 'Short Answer' },
    oral: { bn: 'মৌখিক (Viva)', en: 'Oral Viva' },
  };
  return map[type][lang];
}

export function formatDifficulty(diff: Difficulty, lang: UILanguage): string {
  const map: Record<Difficulty, { bn: string; en: string }> = {
    easy: { bn: 'সহজ', en: 'Easy' },
    medium: { bn: 'মাধ্যম', en: 'Medium' },
    hard: { bn: 'কঠিন', en: 'Hard' },
    adaptive: { bn: 'অ্যাডাপ্টিভ (AI)', en: 'Adaptive (AI)' },
  };
  return map[diff][lang];
}

export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Note';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(ms: number | undefined, lang: UILanguage): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export function formatShortDate(ms: number | undefined, lang: UILanguage): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}
