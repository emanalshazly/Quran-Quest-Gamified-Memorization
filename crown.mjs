const SURAH_COUNT = 114;
const GEM_COUNT = 6236;

function indexCatalog(surahs) {
  if (!Array.isArray(surahs) || surahs.length !== SURAH_COUNT) return null;

  const versesBySurah = new Map();
  for (const surah of surahs) {
    const number = surah?.number;
    const count = surah?.versesCount;
    if (!Number.isInteger(number) || number < 1 || number > SURAH_COUNT
      || !Number.isInteger(count) || count < 1 || count > 286 || versesBySurah.has(number)) return null;
    versesBySurah.set(number, count);
  }

  const ranges = new Map();
  let offset = 0;
  for (let number = 1; number <= SURAH_COUNT; number += 1) {
    const count = versesBySurah.get(number);
    ranges.set(number, { offset, count });
    offset += count;
  }
  return offset === GEM_COUNT ? ranges : null;
}

function findGemIndex(ranges, key) {
  if (typeof key !== 'string') return null;
  const [surah, verse] = key.split(':').map(Number);
  const range = ranges.get(surah);
  if (!range || !Number.isInteger(verse) || verse < 1 || verse > range.count
    || key !== `${surah}:${verse}`) return null;
  return range.offset + verse - 1;
}

export function getGemIndex(surahs, key) {
  const ranges = indexCatalog(surahs);
  return ranges ? findGemIndex(ranges, key) : null;
}

export function getCrownProgress(progress, surahs) {
  const ranges = indexCatalog(surahs);
  const indices = [];
  // A partial catalog cannot supply trustworthy offsets for all 114 surahs.
  if (ranges) {
    for (const [key, record] of Object.entries(progress?.verses ?? {})) {
      const savedAt = record?.memorizedAt;
      if (typeof savedAt !== 'string' || !savedAt.includes('T') || !Number.isFinite(Date.parse(savedAt))) continue;

      const index = findGemIndex(ranges, key);
      if (index !== null) indices.push(index);
    }
  }

  const filled = new Set(indices.sort((a, b) => a - b));
  return { total: GEM_COUNT, earned: filled.size, filled };
}
