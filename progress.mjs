const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DATE_MS = 8.64e15;
const GOAL_TARGET = 3;
const GOAL_REWARD = 50;

export function createProgress() {
  return { version: 1, points: 0, verses: {}, days: {} };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isVerseKey(value) {
  if (typeof value !== 'string') return false;
  const match = /^([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(value);
  return Boolean(match && Number(match[1]) <= 114 && Number(match[2]) <= 286);
}

function toDate(value) {
  if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function toStoredTimestamp(value) {
  return typeof value === 'string' ? toDate(value)?.toISOString() ?? null : null;
}

function toCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function isQuality(value) {
  return Number.isInteger(value) && value >= 0 && value <= 5;
}

function toEaseFactor(value) {
  return Number.isFinite(value) && value >= 1.3 && Number.isSafeInteger(Math.round(value * 100))
    ? Math.round(value * 100) / 100
    : 2.5;
}

function getMastery(repetitionCount, easeFactor) {
  if (repetitionCount >= 8 && easeFactor >= 2.5) return 'master';
  if (repetitionCount >= 5 && easeFactor >= 2) return 'advanced';
  if (repetitionCount >= 3 && easeFactor >= 1.8) return 'intermediate';
  return 'beginner';
}

function normalizeVerse(value) {
  if (!isRecord(value)) return null;
  const memorizedAt = toStoredTimestamp(value.memorizedAt);
  const nextReviewAt = toStoredTimestamp(value.nextReviewAt);
  if (!memorizedAt || !nextReviewAt || Date.parse(nextReviewAt) < Date.parse(memorizedAt)) return null;

  const lastReviewAt = toStoredTimestamp(value.lastReviewAt);
  const easeFactor = toEaseFactor(value.easeFactor);
  const repetitionCount = toCount(value.repetitionCount);
  return {
    memorizedAt,
    nextReviewAt,
    lastReviewAt: lastReviewAt && Date.parse(lastReviewAt) >= Date.parse(memorizedAt) ? lastReviewAt : null,
    quality: isQuality(value.quality) ? value.quality : 3,
    easeFactor,
    intervalDays: toCount(value.intervalDays),
    repetitionCount,
    mastery: getMastery(repetitionCount, easeFactor),
  };
}

function isDayKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toDate(`${value}T00:00:00.000Z`)?.toISOString().slice(0, 10) === value;
}

export function normalizeProgress(value) {
  const progress = createProgress();
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return progress;
    }
  }
  if (!isRecord(value) || value.version !== progress.version) return progress;

  progress.points = toCount(value.points);
  if (isRecord(value.verses)) {
    for (const [key, stored] of Object.entries(value.verses)) {
      if (!isVerseKey(key)) continue;
      const verse = normalizeVerse(stored);
      if (verse) progress.verses[key] = verse;
    }
  }

  if (isRecord(value.days)) {
    for (const [key, stored] of Object.entries(value.days)) {
      if (!isDayKey(key) || !isRecord(stored)) continue;
      const successfulVerses = Array.isArray(stored.successfulVerses)
        ? [...new Set(stored.successfulVerses.filter(isVerseKey))].slice(0, GOAL_TARGET)
        : [];
      progress.days[key] = {
        successfulVerses,
        bonusAwarded: stored.bonusAwarded === true || successfulVerses.length === GOAL_TARGET,
      };
    }
  }
  return progress;
}

export function calculateNextReview({
  quality, easeFactor = 2.5, intervalDays = 0, repetitionCount = 0, now = new Date(),
}) {
  const date = toDate(now);
  if (!date || !isQuality(quality)) throw new RangeError('Expected a valid review date and quality between 0 and 5');

  const difficulty = 5 - quality;
  const newEaseFactor = Math.max(130, Math.round(toEaseFactor(easeFactor) * 100)
    + 10 - difficulty * (8 + difficulty * 2)) / 100;
  const newRepetitionCount = quality >= 3 ? Math.min(toCount(repetitionCount) + 1, Number.MAX_SAFE_INTEGER) : 0;
  let newInterval = 0;
  if (newRepetitionCount === 1) newInterval = 1;
  else if (newRepetitionCount === 2) newInterval = 6;
  else if (newRepetitionCount > 2) newInterval = Math.round(toCount(intervalDays) * newEaseFactor);

  // Stay inside the representable Date range even when saved data is malformed.
  newInterval = Math.min(newInterval, Math.floor((MAX_DATE_MS - date.getTime()) / DAY_MS));
  return {
    nextReviewAt: new Date(date.getTime() + newInterval * DAY_MS).toISOString(),
    easeFactor: newEaseFactor,
    intervalDays: newInterval,
    repetitionCount: newRepetitionCount,
    mastery: getMastery(newRepetitionCount, newEaseFactor),
  };
}

function localDay(date) {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDailyGoal(progress, now = new Date()) {
  const date = toDate(now);
  const day = date ? progress.days[localDay(date)] : null;
  const completed = day?.bonusAwarded ?? false;
  return {
    count: completed ? GOAL_TARGET : day?.successfulVerses.length ?? 0,
    target: GOAL_TARGET,
    reward: GOAL_REWARD,
    completed,
  };
}

function moveToPreviousDay(date) {
  date.setDate(date.getDate() - 1);
}

export function getStreak(progress, now = new Date()) {
  const date = toDate(now);
  if (!date) return 0;

  // A streak from yesterday stays visible until today has elapsed.
  if (!progress.days[localDay(date)]) moveToPreviousDay(date);
  let streak = 0;
  while (progress.days[localDay(date)]) {
    streak += 1;
    moveToPreviousDay(date);
  }
  return streak;
}

export function getDueReviews(progress, now = new Date()) {
  const date = toDate(now);
  if (!date) return [];
  const dueBy = date.getTime();
  return Object.entries(progress.verses)
    .filter(([, verse]) => Date.parse(verse.nextReviewAt) <= dueBy)
    .map(([key, verse]) => ({ key, ...verse }))
    .sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt)
      || a.key.localeCompare(b.key, 'en', { numeric: true }));
}

function unchanged(progress, status) {
  return { progress, status, pointsEarned: 0, dailyGoalCompleted: false };
}

function saveAction(progress, key, verse, date, basePoints) {
  const dateKey = localDay(date);
  const previousDay = progress.days[dateKey] ?? { successfulVerses: [], bonusAwarded: false };
  const shouldAddVerse = basePoints > 0 && previousDay.successfulVerses.length < GOAL_TARGET
    && !previousDay.successfulVerses.includes(key);
  const successfulVerses = shouldAddVerse ? [...previousDay.successfulVerses, key] : previousDay.successfulVerses;
  const dailyGoalCompleted = shouldAddVerse && successfulVerses.length === GOAL_TARGET && !previousDay.bonusAwarded;
  const pointsEarned = basePoints + (dailyGoalCompleted ? GOAL_REWARD : 0);

  return {
    progress: {
      ...progress,
      points: Math.min(progress.points + pointsEarned, Number.MAX_SAFE_INTEGER),
      verses: { ...progress.verses, [key]: verse },
      days: {
        ...progress.days,
        [dateKey]: { successfulVerses, bonusAwarded: previousDay.bonusAwarded || dailyGoalCompleted },
      },
    },
    status: 'saved',
    pointsEarned,
    dailyGoalCompleted,
  };
}

export function recordPractice(progress, key, quality, now = new Date()) {
  const date = toDate(now);
  if (!date || !isVerseKey(key) || !isQuality(quality) || quality < 3) return unchanged(progress, 'invalid');
  if (progress.verses[key]) return unchanged(progress, 'already_memorized');

  const verse = {
    memorizedAt: date.toISOString(),
    lastReviewAt: null,
    quality,
    ...calculateNextReview({ quality, now: date }),
  };
  return saveAction(progress, key, verse, date, 10);
}

export function recordReview(progress, key, quality, now = new Date()) {
  const date = toDate(now);
  if (!date || !isVerseKey(key) || !isQuality(quality)) return unchanged(progress, 'invalid');
  const memorized = progress.verses[key];
  if (!memorized) return unchanged(progress, 'not_memorized');
  if (date.getTime() < Date.parse(memorized.nextReviewAt)) return unchanged(progress, 'not_due');

  const verse = {
    ...memorized,
    quality,
    lastReviewAt: date.toISOString(),
    ...calculateNextReview({ ...memorized, quality, now: date }),
  };
  return saveAction(progress, key, verse, date, quality >= 3 ? 5 : 0);
}
