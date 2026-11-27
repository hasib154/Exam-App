import type {
  Mistake,
  MistakeRecallGrade,
  MistakeStatus,
  SubjectColor,
  SrsQuality,
  UILanguage,
} from '../types';

export interface ColorThemeTokens {
  key: SubjectColor;
  labelBn: string;
  labelEn: string;
  cardBg: string;
  cardHoverBg: string;
  cardBorder: string;
  headerBand: string;
  accentText: string;
  swatchBg: string;
  chartHex: string;
}

export const SUBJECT_COLORS: SubjectColor[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
  'teal',
  'orange',
];

export const COLOR_THEMES: Record<SubjectColor, ColorThemeTokens> = {
  indigo: {
    key: 'indigo',
    labelBn: 'নীল',
    labelEn: 'Indigo',
    cardBg: 'bg-indigo-50/75',
    cardHoverBg: 'hover:bg-indigo-50',
    cardBorder: 'border-indigo-200',
    headerBand: 'bg-indigo-600',
    accentText: 'text-indigo-800',
    swatchBg: 'bg-indigo-600',
    chartHex: '#4F46E5',
  },
  emerald: {
    key: 'emerald',
    labelBn: 'সবুজ',
    labelEn: 'Emerald',
    cardBg: 'bg-emerald-50/75',
    cardHoverBg: 'hover:bg-emerald-50',
    cardBorder: 'border-emerald-200',
    headerBand: 'bg-emerald-600',
    accentText: 'text-emerald-800',
    swatchBg: 'bg-emerald-600',
    chartHex: '#059669',
  },
  amber: {
    key: 'amber',
    labelBn: 'সোনালী',
    labelEn: 'Amber',
    cardBg: 'bg-amber-50/80',
    cardHoverBg: 'hover:bg-amber-50',
    cardBorder: 'border-amber-200',
    headerBand: 'bg-amber-500',
    accentText: 'text-amber-900',
    swatchBg: 'bg-amber-500',
    chartHex: '#D97706',
  },
  rose: {
    key: 'rose',
    labelBn: 'গোলাপী',
    labelEn: 'Rose',
    cardBg: 'bg-rose-50/75',
    cardHoverBg: 'hover:bg-rose-50',
    cardBorder: 'border-rose-200',
    headerBand: 'bg-rose-600',
    accentText: 'text-rose-800',
    swatchBg: 'bg-rose-600',
    chartHex: '#E11D48',
  },
  sky: {
    key: 'sky',
    labelBn: 'আকাশী',
    labelEn: 'Sky',
    cardBg: 'bg-sky-50/80',
    cardHoverBg: 'hover:bg-sky-50',
    cardBorder: 'border-sky-200',
    headerBand: 'bg-sky-600',
    accentText: 'text-sky-900',
    swatchBg: 'bg-sky-600',
    chartHex: '#0284C7',
  },
  violet: {
    key: 'violet',
    labelBn: 'বেগুনি',
    labelEn: 'Violet',
    cardBg: 'bg-violet-50/75',
    cardHoverBg: 'hover:bg-violet-50',
    cardBorder: 'border-violet-200',
    headerBand: 'bg-violet-600',
    accentText: 'text-violet-800',
    swatchBg: 'bg-violet-600',
    chartHex: '#7C3AED',
  },
  teal: {
    key: 'teal',
    labelBn: 'টিল',
    labelEn: 'Teal',
    cardBg: 'bg-teal-50/75',
    cardHoverBg: 'hover:bg-teal-50',
    cardBorder: 'border-teal-200',
    headerBand: 'bg-teal-600',
    accentText: 'text-teal-800',
    swatchBg: 'bg-teal-600',
    chartHex: '#0D9488',
  },
  orange: {
    key: 'orange',
    labelBn: 'কমলা',
    labelEn: 'Orange',
    cardBg: 'bg-orange-50/80',
    cardHoverBg: 'hover:bg-orange-50',
    cardBorder: 'border-orange-200',
    headerBand: 'bg-orange-500',
    accentText: 'text-orange-900',
    swatchBg: 'bg-orange-500',
    chartHex: '#EA580C',
  },
};

export function getColorTheme(color?: SubjectColor, fallbackIdx = 0): ColorThemeTokens {
  if (color && COLOR_THEMES[color]) {
    return COLOR_THEMES[color];
  }
  return COLOR_THEMES[SUBJECT_COLORS[fallbackIdx % SUBJECT_COLORS.length]];
}

// --- Spaced Repetition System (SRS) Helpers ---

const DAY_MS = 24 * 60 * 60 * 1000;
const SRS_INTERVAL_LADDER = [1, 3, 7, 14, 30, 60, 120];

export function computeNextSrs(
  currentLevel: number,
  quality: SrsQuality,
): { srsLevel: number; srsIntervalDays: number; nextReviewAtMs: number } {
  let nextLevel = currentLevel;
  if (quality === 'again') {
    nextLevel = 0;
  } else if (quality === 'good') {
    nextLevel = Math.min(currentLevel + 1, 20);
  } else {
    nextLevel = Math.min(currentLevel + 2, 20);
  }

  const intervalDays =
    quality === 'again'
      ? 1
      : SRS_INTERVAL_LADDER[Math.min(nextLevel, SRS_INTERVAL_LADDER.length - 1)];

  return {
    srsLevel: nextLevel,
    srsIntervalDays: intervalDays,
    nextReviewAtMs: Date.now() + intervalDays * DAY_MS,
  };
}

export function getSrsDueState(
  nextReviewAtMs: number | undefined,
  reviewCount: number | undefined,
): 'unscheduled' | 'overdue' | 'due_today' | 'upcoming' {
  if (!nextReviewAtMs || nextReviewAtMs <= 0) {
    return reviewCount && reviewCount > 0 ? 'upcoming' : 'unscheduled';
  }
  const now = Date.now();
  const diff = nextReviewAtMs - now;
  if (diff < -DAY_MS) return 'overdue';
  if (diff <= 6 * 60 * 60 * 1000) return 'due_today';
  return 'upcoming';
}

export function formatSrsDueLabel(
  nextReviewAtMs: number | undefined,
  reviewCount: number | undefined,
  lang: UILanguage,
): string {
  const state = getSrsDueState(nextReviewAtMs, reviewCount);
  if (state === 'unscheduled') {
    return lang === 'bn' ? 'প্রথম রিভিশন বাকি' : 'Ready for first review';
  }
  if (state === 'overdue') {
    const overdueDays = Math.max(1, Math.floor((Date.now() - (nextReviewAtMs || 0)) / DAY_MS));
    return lang === 'bn'
      ? `${overdueDays} দিন বিলম্বিত — এখনই রিভিশন দিন`
      : `Overdue by ${overdueDays}d — review now`;
  }
  if (state === 'due_today') {
    return lang === 'bn' ? 'আজ রিভিশনের সময় হয়েছে' : 'Due for review today';
  }
  const daysLeft = Math.max(1, Math.ceil(((nextReviewAtMs || 0) - Date.now()) / DAY_MS));
  return lang === 'bn' ? `${daysLeft} দিন পর রিভিশন` : `Review in ${daysLeft}d`;
}

// --- SM-2 Spaced Repetition Metric System for Mistake Mastery Over Time ---

export interface EffectiveMistakeMetrics {
  masteryScore: number; // 0..100 long-term mastery progress
  retentionScore: number; // 0..100 live Ebbinghaus forgetting-curve retention over time
  srsIntervalDays: number;
  srsEaseFactor: number;
  srsStreak: number;
  lastReviewedAtMs: number;
  nextReviewAtMs: number;
  isDueNow: boolean;
}

export function getEffectiveMistakeMetrics(
  mistake: Mistake,
  nowMs: number = Date.now(),
): EffectiveMistakeMetrics {
  const createdMs = mistake.createdAt?.toMillis() ?? nowMs;
  const updatedMs = mistake.updatedAt?.toMillis() ?? createdMs;
  const lastReviewedAtMs =
    typeof mistake.lastReviewedAtMs === 'number' && mistake.lastReviewedAtMs > 0
      ? mistake.lastReviewedAtMs
      : updatedMs;

  const isMastered = mistake.status === 'mastered';
  const defaultMastery = isMastered
    ? 100
    : Math.min(85, 15 + Math.max(0, mistake.reviewCount || 0) * 20);
  const masteryScore =
    typeof mistake.masteryScore === 'number'
      ? Math.max(0, Math.min(100, Math.round(mistake.masteryScore)))
      : defaultMastery;

  const srsIntervalDays =
    typeof mistake.srsIntervalDays === 'number' && mistake.srsIntervalDays >= 1
      ? Math.round(mistake.srsIntervalDays)
      : isMastered
        ? 30
        : Math.max(1, [1, 3, 7, 14, 30][Math.min(mistake.reviewCount || 0, 4)]);

  const srsEaseFactor =
    typeof mistake.srsEaseFactor === 'number' &&
    mistake.srsEaseFactor >= 1.3 &&
    mistake.srsEaseFactor <= 3.0
      ? Math.round(mistake.srsEaseFactor * 100) / 100
      : 2.5;

  const srsStreak =
    typeof mistake.srsStreak === 'number' && mistake.srsStreak >= 0
      ? Math.round(mistake.srsStreak)
      : isMastered
        ? Math.max(3, mistake.reviewCount || 3)
        : Math.max(0, mistake.reviewCount || 0);

  const nextReviewAtMs =
    typeof mistake.nextReviewAtMs === 'number' && mistake.nextReviewAtMs > 0
      ? mistake.nextReviewAtMs
      : lastReviewedAtMs + srsIntervalDays * DAY_MS;

  // Ebbinghaus forgetting curve: R(t) = exp(-t / S) where stability S scales with SM-2 interval & ease factor
  const elapsedDays = Math.max(0, (nowMs - lastReviewedAtMs) / DAY_MS);
  const stabilityDays = Math.max(
    1.1,
    srsIntervalDays * (srsEaseFactor / 2.0) * (isMastered ? 1.6 : 1.0),
  );
  const rawRetention = 100 * Math.exp(-elapsedDays / stabilityDays);
  const retentionScore = Math.max(8, Math.min(100, Math.round(rawRetention)));

  const isDueNow = !isMastered && nextReviewAtMs <= nowMs + 6 * 60 * 60 * 1000;

  return {
    masteryScore,
    retentionScore,
    srsIntervalDays,
    srsEaseFactor,
    srsStreak,
    lastReviewedAtMs,
    nextReviewAtMs,
    isDueNow,
  };
}

export function computeMistakeSrsEvaluation(
  mistake: Mistake,
  grade: MistakeRecallGrade,
  nowMs: number = Date.now(),
): {
  status: MistakeStatus;
  masteryScore: number;
  srsIntervalDays: number;
  srsEaseFactor: number;
  srsStreak: number;
  lastReviewedAtMs: number;
  nextReviewAtMs: number;
  reviewCount: number;
} {
  const prev = getEffectiveMistakeMetrics(mistake, nowMs);
  let ease = prev.srsEaseFactor;
  let streak = prev.srsStreak;
  let interval = prev.srsIntervalDays;
  let mastery = prev.masteryScore;

  if (grade === 'again') {
    streak = 0;
    interval = 1;
    ease = Math.max(1.3, Math.round((ease - 0.2) * 100) / 100);
    mastery = Math.max(10, mastery - 20);
  } else if (grade === 'hard') {
    streak = Math.max(1, streak);
    interval = Math.min(365, Math.max(1, Math.round(interval * 1.25)));
    ease = Math.max(1.3, Math.round((ease - 0.15) * 100) / 100);
    mastery = Math.min(92, mastery + 12);
  } else if (grade === 'good') {
    streak = Math.min(1000, streak + 1);
    if (streak === 1) interval = 1;
    else if (streak === 2) interval = 4;
    else interval = Math.min(365, Math.max(interval + 1, Math.round(interval * ease)));
    ease = Math.min(3.0, Math.round((ease + 0.04) * 100) / 100);
    mastery = Math.min(100, mastery + 25);
  } else {
    // easy
    streak = Math.min(1000, streak + 1);
    if (streak === 1) interval = 3;
    else if (streak === 2) interval = 7;
    else interval = Math.min(365, Math.max(interval + 2, Math.round(interval * ease * 1.3)));
    ease = Math.min(3.0, Math.round((ease + 0.15) * 100) / 100);
    mastery = Math.min(100, mastery + 35);
  }

  const promotedToMastered = mastery >= 95 && grade !== 'again';
  const finalMastery = promotedToMastered ? 100 : mastery;
  const status: MistakeStatus = promotedToMastered ? 'mastered' : 'needs_review';

  return {
    status,
    masteryScore: finalMastery,
    srsIntervalDays: Math.max(1, Math.min(365, interval)),
    srsEaseFactor: Math.max(1.3, Math.min(3.0, ease)),
    srsStreak: streak,
    lastReviewedAtMs: nowMs,
    nextReviewAtMs: nowMs + interval * DAY_MS,
    reviewCount: Math.min((mistake.reviewCount || 0) + 1, 1000),
  };
}

export interface MasteryBadgeMeta {
  tier: 'weak' | 'practicing' | 'almost' | 'mastered';
  label: string;
  badgeClasses: string;
  barClasses: string;
  textClasses: string;
}

export function getMasteryBadgeMeta(
  masteryScore: number,
  status: MistakeStatus,
  lang: UILanguage,
): MasteryBadgeMeta {
  if (status === 'mastered' || masteryScore >= 95) {
    return {
      tier: 'mastered',
      label: lang === 'bn' ? 'সম্পূর্ণ আয়ত্ত' : 'Mastered',
      badgeClasses: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      barClasses: 'bg-emerald-600',
      textClasses: 'text-emerald-700',
    };
  }
  if (masteryScore >= 70) {
    return {
      tier: 'almost',
      label: lang === 'bn' ? 'প্রায় আয়ত্ত' : 'Almost Mastered',
      badgeClasses: 'bg-blue-50 text-blue-800 border-blue-300',
      barClasses: 'bg-blue-600',
      textClasses: 'text-blue-700',
    };
  }
  if (masteryScore >= 40) {
    return {
      tier: 'practicing',
      label: lang === 'bn' ? 'অনুশীলন চলছে' : 'Practicing',
      badgeClasses: 'bg-amber-50 text-amber-900 border-amber-300',
      barClasses: 'bg-amber-500',
      textClasses: 'text-amber-800',
    };
  }
  return {
    tier: 'weak',
    label: lang === 'bn' ? 'দুর্বল / নতুন' : 'Needs Focus',
    badgeClasses: 'bg-rose-50 text-rose-800 border-rose-300',
    barClasses: 'bg-rose-600',
    textClasses: 'text-rose-700',
  };
}

