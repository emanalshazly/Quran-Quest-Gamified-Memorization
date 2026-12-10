import { getStreak } from './progress.mjs';

const MISSIONS = [
  { surahNumber: 112, title: 'بوابة الرحلة', icon: '✦' },
  { surahNumber: 113, title: 'وادي الفجر', icon: '☀' },
  { surahNumber: 114, title: 'واحة الأمان', icon: '✿' },
  { surahNumber: 108, title: 'نبع الخير', icon: '≋' },
  { surahNumber: 103, title: 'جسر الوقت', icon: '◇' },
  { surahNumber: 110, title: 'قمة النصر', icon: '⚑' },
];

const AWARDS = [
  { id: 'first-verse', title: 'أول آية', description: 'احفظ آيتك الأولى', icon: '✦' },
  { id: 'first-surah', title: 'حافظ سورة', description: 'أكمل حفظ سورة كاملة', icon: '★' },
  { id: 'first-review', title: 'أول مراجعة', description: 'أتمّ مراجعة آية محفوظة', icon: '↻' },
  { id: 'daily-goal', title: 'بطل التحدّي', description: 'أكمل التحدّي اليومي مرة واحدة', icon: '⚑' },
  { id: 'three-day-streak', title: 'ثلاثة أيام متتالية', description: 'احفظ أو راجع ثلاثة أيام متتالية', icon: '☀' },
];

function collectMemorizedVerses(progress, catalog) {
  const bySurah = new Map();
  const keys = new Set();
  let reviewed = false;
  for (const [key, record] of Object.entries(progress.verses)) {
    const [surah, verse] = key.split(':').map(Number);
    const available = catalog.get(surah);
    if (!available || !Number.isInteger(verse) || verse < 1 || verse > available.versesCount
      || key !== `${surah}:${verse}` || !record?.memorizedAt) continue;

    if (!bySurah.has(surah)) bySurah.set(surah, new Set());
    bySurah.get(surah).add(verse);
    keys.add(key);
    if (record.lastReviewAt) reviewed = true;
  }
  return { bySurah, keys, reviewed };
}

function getActivityDays(progress, now) {
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  return Object.entries(progress.days)
    .map(([key, day]) => ({ date: new Date(`${key}T12:00:00`), day }))
    .filter(({ date }) => date <= endOfDay);
}

export function getJourney(progress, surahs, now = new Date()) {
  const catalog = new Map(surahs.map(surah => [surah.number, surah]));
  const memorized = collectMemorizedVerses(progress, catalog);
  let next = null;
  const stops = [];

  for (const mission of MISSIONS) {
    const surah = catalog.get(mission.surahNumber);
    if (!surah?.versesCount) continue;

    const memorizedVerses = memorized.bySurah.get(mission.surahNumber) ?? new Set();
    const complete = memorizedVerses.size === surah.versesCount;
    let nextVerseIndex = 0;
    while (memorizedVerses.has(nextVerseIndex + 1)) nextVerseIndex += 1;

    const stop = {
      ...mission,
      nameAr: surah.nameAr,
      versesCount: surah.versesCount,
      memorizedCount: memorizedVerses.size,
      nextVerseIndex: complete ? null : nextVerseIndex,
      complete,
      status: complete ? 'completed' : next ? 'upcoming' : 'current',
      stars: complete ? 1 : 0,
      // Display base practice points already earned across this surah.
      points: complete ? surah.versesCount * 10 : 0,
    };
    if (!next && !complete) next = stop;
    stops.push(stop);
  }

  const activityDays = getActivityDays(progress, now);
  const earned = {
    'first-verse': memorized.keys.size > 0,
    'first-surah': [...memorized.bySurah].some(([number, verses]) => verses.size === catalog.get(number).versesCount),
    'first-review': memorized.reviewed,
    'daily-goal': activityDays.some(({ day }) => day.bonusAwarded),
    'three-day-streak': activityDays.some(({ date }) => getStreak(progress, date) >= 3),
  };

  return {
    stops,
    next,
    completedCount: stops.filter(stop => stop.complete).length,
    total: stops.length,
    awards: AWARDS.map(award => ({ ...award, earned: earned[award.id] })),
  };
}
