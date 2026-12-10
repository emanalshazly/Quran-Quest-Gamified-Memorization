import {
  createProgress,
  getDailyGoal,
  getDueReviews,
  normalizeProgress,
  recordPractice,
  recordReview,
} from './progress.mjs';
import { getJourney } from './journey.mjs';
import { getCrownProgress, getGemIndex } from './crown.mjs';
import { renderCrown } from './crown-view.mjs';

const PROGRESS_KEY = 'quran-quest.web.progress.v1';
const SETTINGS_KEY = 'quran-quest.web.settings.v1';
const RECITERS = {
  minshawi: { name: 'محمد صديق المنشاوي', folder: 'Minshawy_Murattal_128kbps' },
  abdulbasit: { name: 'عبد الباسط عبد الصمد', folder: 'Abdul_Basit_Murattal_64kbps' },
  maher: { name: 'ماهر المعيقلي', folder: 'MaherAlMuaiqly128kbps' },
};
const COMPANIONS = {
  adam: {
    name: 'آدم',
    description: 'خطوة صغيرة، ثم مغامرة جديدة!',
    study: 'استمع للآية وردّدها معي. خذ وقتك!',
    recall: 'جاهز؟ جرّب أن تقرأ الآية من ذاكرتك.',
    compare: 'قارن تلاوتك بالنص. كيف كان التسميع؟',
    review: 'لنسترجع آية حفظناها من قبل. جرّب تلاوتها أولًا.',
    success: 'رائع! كل آية تحفظها تضيء جوهرة في تاجك.',
    reviewSuccess: 'أحسنت التذكّر! صارت الآية أثبت في ذاكرتك.',
    encouragement: 'المحاولة جزء من الحفظ. لنقرأها معًا مرة أخرى.',
  },
  noor: {
    name: 'نور',
    description: 'نحفظ بهدوء، آيةً كل مرة.',
    study: 'استمع بهدوء، ثم ردّد الكلمات التي سمعتها.',
    recall: 'تذكّر بداية الآية وسمّعها بصوتك، على مهل.',
    compare: 'اقرأ النص مرة أخرى وفكّر في الكلمات التي تذكّرتها.',
    review: 'جميل أنك عدت للمراجعة. سمّع الآية قبل أن تظهرها.',
    success: 'أحسنت! لنحتفظ بهذا الإنجاز ونواصل الرحلة.',
    reviewSuccess: 'رائع! اكتملت هذه المراجعة وثبّتت الآية في ذاكرتك.',
    encouragement: 'لا بأس. سنقرأ الآية ونحاول تذكّرها من جديد.',
  },
};

const number = new Intl.NumberFormat('ar-EG', { useGrouping: false }).format;
const gemNumber = new Intl.NumberFormat('ar-EG').format;
const element = (id) => document.getElementById(id);
const search = element('surah-search');
const library = element('surah-list');
const quest = element('quest-view');
const review = element('review-view');
const journey = element('journey-view');
const libraryPanel = element('library-panel');
const journeyHero = element('journey-hero');
const journeyMap = element('journey-map');
const journeyAwards = element('journey-awards');
const crownPanel = element('crown-panel');
const crownCanvas = element('crown-canvas');
const crownCaption = element('crown-caption');
const companionOptions = element('companion-options');
const guide = element('companion-guide');
const questTab = element('quest-tab');
const reviewTab = element('review-tab');
const journeyTab = element('journey-tab');
const libraryTab = element('library-tab');
const audio = element('audio-player');

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const message = (text) => { element('status-message').textContent = text; };

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const storedSettings = readStorage(SETTINGS_KEY);
const state = {
  surahs: [],
  selected: null,
  verses: [],
  index: 0,
  loading: true,
  loadError: false,
  activeTab: 'journey',
  mode: 'study',
  revealed: false,
  attempt: null,
  attemptResult: null,
  reviewKey: null,
  reviewVerse: null,
  reviewLoading: false,
  reviewError: false,
  reviewRevealed: false,
  companion: Object.hasOwn(COMPANIONS, storedSettings?.companion) ? storedSettings.companion : 'adam',
  guideMoment: null,
  latestGem: null,
  reciter: Object.hasOwn(RECITERS, storedSettings?.reciter) ? storedSettings.reciter : 'minshawi',
  progress: normalizeProgress(readStorage(PROGRESS_KEY) ?? createProgress()),
};

const cachedSurahs = new Map();
let crownProgress = getCrownProgress(state.progress, state.surahs);
let crownFrame = null;
let surahRequest = 0;
let reviewRequest = 0;

async function readData(path) {
  const response = await fetch(new URL(`./data/${path}`, import.meta.url));
  if (!response.ok) throw new Error(`Data request returned ${response.status}`);
  return response.json();
}

async function loadVerses(surahNumber) {
  if (!cachedSurahs.has(surahNumber)) {
    const request = readData(`surahs/${surahNumber}.json`).catch((error) => {
      cachedSurahs.delete(surahNumber);
      throw error;
    });
    cachedSurahs.set(surahNumber, request);
  }
  return cachedSurahs.get(surahNumber);
}

function saveSettings() {
  writeStorage(SETTINGS_KEY, {
    companion: state.companion,
    reciter: state.reciter,
    surah: state.selected?.number,
    verseIndex: state.index,
  });
}

function normalizeSearch(text) {
  return text.toLowerCase().replace(/[\u064b-\u065f\u0670\u06d6-\u06edـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).trim();
}

const getVerseKey = (surahNumber, verseNumber) => `${surahNumber}:${verseNumber}`;
const currentVerse = () => state.verses[state.index];

function renderLibrary() {
  const term = normalizeSearch(search.value);
  const perSurah = {};
  for (const key of Object.keys(state.progress.verses)) {
    const surah = key.split(':')[0];
    perSurah[surah] = (perSurah[surah] || 0) + 1;
  }

  const matching = state.surahs.filter((surah) => {
    return String(surah.number) === term || normalizeSearch(`${surah.nameAr} ${surah.nameEn}`).includes(term);
  });

  library.innerHTML = matching.map((surah) => {
    const memorized = perSurah[surah.number] || 0;
    return `<button type="button" class="surah-option${memorized === surah.versesCount ? ' is-memorized' : ''}"
      data-surah="${surah.number}"${surah.number === state.selected?.number ? ' aria-current="true"' : ''}>
      <span class="surah-number">${number(surah.number)}</span>
      <span class="surah-option-copy"><span class="surah-option-name">${escape(surah.nameAr)}</span>
      <span class="surah-option-meta">${number(surah.versesCount)} آية</span></span>
      ${memorized ? `<span class="surah-option-progress" aria-label="محفوظة: ${number(memorized)}">${number(memorized)}/${number(surah.versesCount)}</span>` : ''}
    </button>`;
  }).join('') || (state.surahs.length ? '<p class="inline-note">لا توجد سور مطابقة.</p>' : '');
}

function renderSummary() {
  const goal = getDailyGoal(state.progress);
  const due = getDueReviews(state.progress).length;
  element('total-points').textContent = number(state.progress.points);
  element('memorized-count').textContent = number(Object.keys(state.progress.verses).length);
  element('review-count').textContent = number(due);
  element('challenge-value').textContent = goal.completed ? 'اكتمل' : `${number(goal.count)} من ${number(goal.target)}`;
  element('challenge-progress').value = goal.count;
  updateCrown();
}

function queueCrownPaint() {
  if (crownFrame !== null) return;
  crownFrame = requestAnimationFrame(() => {
    crownFrame = null;
    if (!journey.hidden) renderCrown(crownCanvas, { ...crownProgress, latest: state.latestGem });
  });
}

function updateCrown() {
  crownProgress = getCrownProgress(state.progress, state.surahs);
  const { total, earned } = crownProgress;
  element('crown-count').textContent = gemNumber(earned);
  element('crown-total').textContent = gemNumber(total);
  const indicator = element('crown-progress');
  indicator.max = total;
  indicator.value = earned;
  crownCanvas.setAttribute('aria-label', `التاج: ${gemNumber(earned)} من ${gemNumber(total)} جوهرة مضاءة`);
  crownCaption.textContent = earned === total ? 'أكملت كل جواهر تاج الكرامة!' : 'كل آية تحفظها تُضيء جوهرة في تاجك.';
  queueCrownPaint();
}

function renderTabs() {
  for (const [name, panel, tab] of [
    ['journey', journey, journeyTab], ['quest', quest, questTab],
    ['review', review, reviewTab], ['library', libraryPanel, libraryTab],
  ]) {
    const selected = state.activeTab === name;
    panel.hidden = !selected;
    tab.setAttribute('aria-pressed', String(selected));
  }
  renderGuide();
}

function companionImage(key, className, attributes = '') {
  return `<img class="${className}" src="./assets/${key}.webp" alt="" ${attributes}>`;
}

function renderCompanions() {
  companionOptions.innerHTML = Object.entries(COMPANIONS).map(([key, companion]) => `
    <button type="button" class="companion-option" data-companion="${key}" aria-pressed="${state.companion === key}">
      ${companionImage(key, 'companion-avatar', 'loading="lazy"')}
      <span class="companion-copy"><strong class="companion-name">${companion.name}</strong>
        <span class="companion-description">${companion.description}</span></span>
    </button>`).join('');
}

function renderJourney() {
  const { next, stops, completedCount, total, awards } = getJourney(state.progress, state.surahs);
  const mapCount = element('journey-count');
  if (mapCount) mapCount.textContent = total ? `${number(completedCount)} من ${number(total)} محطات` : '';
  let title = 'تاج الكرامة';
  let detail = 'استمع إلى الآية، ثم جرّب تسميعها لرفيقك.';
  let action = '';
  if (next) {
    title = `سورة ${escape(next.nameAr)}`;
    detail = `${escape(next.title)} · الآية ${number(next.nextVerseIndex + 1)} من ${number(next.versesCount)}`;
    action = `<button class="button-primary hero-start" type="button" data-mission="${next.surahNumber}">
      ${next.memorizedCount ? 'تابع مهمّتي' : 'ابدأ مهمّتي'} <span aria-hidden="true">←</span></button>`;
  } else if (stops.length) {
    title = 'أكملت المحطات الست!';
    detail = 'اختر سورة جديدة من المكتبة أو راجع ما حفظته.';
    action = '<button class="button-primary hero-start" type="button" data-action="open-library">اختر سورة جديدة</button>';
  } else if (state.loadError) {
    detail = 'تعذّر تحميل السور. حاول مرة أخرى.';
    action = '<button class="button-primary hero-start" type="button" data-action="retry-journey">إعادة المحاولة</button>';
  } else {
    detail = 'جارٍ تحميل المحطات…';
  }

  journeyHero.innerHTML = `<div class="hero-copy"><p class="hero-label"><span aria-hidden="true">✦</span> مهمّتك الآن</p>
      <h2>${title}</h2><p class="hero-description">${detail}</p>
      <div class="hero-actions">${action}
        <button class="button-secondary" type="button" data-action="choose-companion"
          aria-controls="companion-options" aria-label="اختيار رفيق الرحلة، رفيقك الآن ${COMPANIONS[state.companion].name}">
          رفيقي ${COMPANIONS[state.companion].name}</button></div>
      <button class="hero-crown-link" type="button" data-action="view-crown" aria-controls="crown-panel">
        <span aria-hidden="true">◆</span> شاهد تاجك</button></div>
    <div class="hero-characters" aria-hidden="true">
      ${companionImage('adam', 'hero-character hero-character--adam', 'width="493" height="740"')}
      ${companionImage('noor', 'hero-character hero-character--noor', 'width="493" height="740"')}
    </div>`;

  journeyMap.innerHTML = stops.map((stop) => `
    <button type="button" class="journey-stop" data-mission="${stop.surahNumber}" data-state="${stop.status}"
      ${stop.status === 'current' ? 'aria-current="step"' : ''}>
      <span class="stop-icon" aria-hidden="true">${escape(stop.icon)}</span>
      <span class="stop-copy"><span class="stop-title">${escape(stop.title)}</span>
        <span class="stop-meta">سورة ${escape(stop.nameAr)}</span></span>
      <span class="stop-reward" aria-label="${stop.complete ? 'اكتملت' : 'الآيات المحفوظة'}">${stop.complete ? '★' : `${number(stop.memorizedCount)}/${number(stop.versesCount)}`}</span>
      <progress class="stop-progress" max="${stop.versesCount}" value="${stop.memorizedCount}" aria-label="تقدّم حفظ سورة ${escape(stop.nameAr)}"></progress>
    </button>`).join('');

  journeyAwards.innerHTML = awards.map((award) => `
    <article class="journey-award" data-earned="${award.earned}">
      <span class="award-icon" aria-hidden="true">${escape(award.icon)}</span>
      <div class="award-copy"><strong>${escape(award.title)}</strong><span>${award.earned ? 'اكتسبتها!' : escape(award.description)}</span></div>
    </article>`).join('');
  renderCompanions();
}

function renderGuide() {
  const isReview = state.activeTab === 'review';
  guide.hidden = !isReview && state.activeTab !== 'quest';
  if (guide.hidden) return;
  if (isReview && !state.reviewKey && !getDueReviews(state.progress).length && !state.guideMoment) {
    guide.hidden = true;
    return;
  }
  const moment = state.guideMoment || (isReview ? (state.reviewRevealed ? 'compare' : 'review')
    : state.mode === 'study' ? 'study' : state.revealed ? 'compare' : 'recall');
  const companion = COMPANIONS[state.companion];
  guide.innerHTML = `${companionImage(state.companion, 'guide-avatar')}
    <div class="guide-copy"><strong>${companion.name}</strong><p>${companion[moment]}</p></div>`;
}

function verseText(verse, showBismillah = true) {
  return `${showBismillah && verse.bismillah ? `<p class="basmala">${escape(verse.bismillah)}</p>` : ''}
    <p class="verse-arabic" data-verse-prompt lang="ar" tabindex="-1">${escape(verse.text)}</p>`;
}

function verseGem(earned) {
  return `<span class="verse-gem" data-earned="${earned}"><span aria-hidden="true">◆</span>
    ${earned ? 'جوهرة مضاءة' : 'جوهرة الآية'}</span>`;
}

function assessment(reviewing) {
  const action = reviewing ? 'grade-review' : 'grade-practice';
  return `<div class="recall-actions">
    <button type="button" class="button-primary" data-action="${action}" data-quality="4">تذكّرتها</button>
    <button type="button" class="button-secondary" data-action="${action}" data-quality="3">تذكّرتها بصعوبة</button>
    <button type="button" class="button-secondary" data-action="${action}" data-quality="1">أحتاج إلى تدريب</button>
  </div>`;
}

function recallPrompt(action) {
  return `<div class="recall-prompt">
    <p data-verse-prompt tabindex="-1">سمّع الآية من ذاكرتك.</p>
    <button type="button" class="button-primary" data-action="${action}">أظهر الآية للمقارنة</button>
  </div>`;
}

function emptyState(title, detail, action = '', label = '') {
  return `<div class="empty-state"><h2>${title}</h2><p>${detail}</p>
    ${action ? `<button class="button-primary" type="button" data-action="${action}">${label}</button>` : ''}</div>`;
}

function renderQuest() {
  if (state.loading) {
    quest.innerHTML = emptyState('جارٍ تحميل السورة', 'لحظات وتظهر الآيات.');
    return;
  }
  if (state.loadError || !currentVerse()) {
    quest.innerHTML = emptyState('تعذّر تحميل الآيات', 'تحقّق من الاتصال بالإنترنت وحاول مرة أخرى.', 'retry-quest', 'إعادة المحاولة');
    return;
  }

  const verse = currentVerse();
  const studying = state.mode === 'study';
  const memorized = state.progress.verses[getVerseKey(state.selected.number, verse.number)];
  const controls = `<div class="verse-controls">
    <button type="button" class="icon-button" data-action="prev" aria-label="الآية السابقة" ${state.index === 0 ? 'disabled' : ''}><span aria-hidden="true">→</span></button>
    ${studying ? '<button type="button" class="play-button" data-action="play">استمع للتلاوة</button>' : ''}
    <button type="button" class="icon-button" data-action="next" aria-label="الآية التالية" ${state.index >= state.verses.length - 1 ? 'disabled' : ''}><span aria-hidden="true">←</span></button>
    ${studying ? `<label class="reciter-field"><span>القارئ</span><select id="reciter-select">
        ${Object.entries(RECITERS).map(([key, value]) => `<option value="${key}"${key === state.reciter ? ' selected' : ''}>${value.name}</option>`).join('')}
      </select></label>` : ''}
  </div>`;

  let content = verseText(verse);
  if (!studying) {
    if (!state.revealed) content = recallPrompt('reveal-practice');
    else if (!state.attempt) content += assessment(false);
    else {
      const endOfSurah = state.index >= state.verses.length - 1;
      const nextStep = state.attemptResult === 'mission' || endOfSurah ? 'return-journey' : 'next';
      const earnedGem = state.attemptResult === 'saved' || state.attemptResult === 'mission';
      const feedback = earnedGem
        ? `<button type="button" class="inline-note gem-reward${state.attemptResult === 'mission' ? ' mission-reward' : ''}"
          data-action="view-crown" aria-controls="crown-panel" aria-label="${escape(state.attempt)} شاهد تاجك">
          <span aria-hidden="true">◆</span> ${escape(state.attempt)} <span aria-hidden="true">←</span></button>`
        : `<p class="inline-note" role="status">${escape(state.attempt)}</p>`;
      content += `${feedback}
        <div class="recall-actions">
          ${state.attemptResult ? `<button type="button" class="button-primary" data-action="${nextStep}" data-next-step>${nextStep === 'next' ? 'الآية التالية ←' : 'إلى خريطة الرحلة ←'}</button>` : ''}
          <button type="button" class="button-secondary" data-action="repeat-practice">أعد التسميع</button>
        </div>`;
    }
  }

  quest.innerHTML = `<div class="workspace-header">
    <div class="workspace-heading"><p class="eyebrow">الجزء ${number(state.selected.juzNumber)}</p>
      <h2>سورة ${escape(state.selected.nameAr)}</h2></div>
    <div class="mode-switch" aria-label="وضع التدريب">
      <button type="button" class="mode-button" data-action="study" aria-pressed="${studying}">الحفظ</button>
      <button type="button" class="mode-button" data-action="practice" aria-pressed="${!studying}">التسميع</button>
    </div>
  </div>
  <section class="verse-card" aria-label="الآية الحالية">
    <div class="verse-position"><span>الآية ${number(verse.number)} من ${number(state.verses.length)}</span>
      ${verseGem(Boolean(memorized))}</div>
    <div class="verse-body">${content}</div>
    <progress class="verse-progress" max="${state.verses.length}" value="${verse.number}" aria-label="موضع الآية في السورة"></progress>
  </section>
  ${controls}`;
  updateAudioButton();
  renderGuide();
}

function renderReview() {
  const due = getDueReviews(state.progress);
  const heading = `<div class="workspace-header"><div class="workspace-heading"><h2>المراجعة اليومية</h2></div></div>`;
  if (!due.length) {
    const hasMemorized = Object.keys(state.progress.verses).length > 0;
    review.innerHTML = heading + emptyState(
      'لا توجد آيات مستحقة الآن',
      hasMemorized ? 'ستظهر الآيات هنا عند حلول موعد مراجعتها.' : 'سمّع آية لتبدأ أول جولة مراجعة.',
      'go-to-quest', 'العودة إلى الحفظ',
    );
    return;
  }

  const list = `<div class="review-list" aria-label="الآيات المستحقة">${due.map(({ key }) => {
    const [surahNumber, verseNumber] = key.split(':').map(Number);
    const surah = state.surahs.find((item) => item.number === surahNumber);
    return `<button type="button" class="button-secondary" data-review="${escape(key)}"
      aria-pressed="${key === state.reviewKey}">${escape(surah?.nameAr || 'سورة')} · ${number(verseNumber)}</button>`;
  }).join('')}</div>`;

  let content = emptyState('جارٍ تحميل الآية', 'لحظات وتصبح المراجعة جاهزة.');
  if (state.reviewError) content = emptyState('تعذّر تحميل الآية', 'حاول الوصول إليها من جديد.', 'retry-review', 'إعادة المحاولة');
  else if (!state.reviewLoading && state.reviewVerse) {
    content = `<section class="verse-card" aria-label="آية المراجعة">
      <div class="verse-position"><span>الآية ${number(state.reviewVerse.number)}</span>${verseGem(true)}</div>
      <div class="verse-body">${state.reviewRevealed
    ? verseText(state.reviewVerse, false) + assessment(true) : recallPrompt('reveal-review')}</div>
    </section>`;
  }
  review.innerHTML = heading + list + content;
}

function updateAudioButton() {
  const playButton = quest.querySelector('[data-action="play"]');
  if (playButton) {
    playButton.textContent = audio.paused ? '▶︎ استمع للتلاوة' : '⏸︎ أوقف التلاوة مؤقتًا';
  }
}

function stopAudio() {
  audio.pause();
  if (audio.hasAttribute('src')) {
    audio.removeAttribute('src');
    audio.load();
  }
}

async function playOrPause() {
  const verse = currentVerse();
  if (!verse) return;
  if (!audio.paused) {
    audio.pause();
    return;
  }
  const serial = [state.selected.number, verse.number].map((value) => String(value).padStart(3, '0')).join('');
  const source = `https://everyayah.com/data/${RECITERS[state.reciter].folder}/${serial}.mp3`;
  if (audio.src !== source) audio.src = source;
  try {
    await audio.play();
  } catch (error) {
    if (error.name !== 'AbortError') message('تعذّر تشغيل التلاوة. حاول مرة أخرى.');
  }
}

function resetAttempt() {
  state.revealed = false;
  state.attempt = null;
  state.attemptResult = null;
  state.guideMoment = null;
}

async function selectSurah(surahNumber, verseIndex, openQuest = true) {
  const surah = state.surahs.find((entry) => entry.number === surahNumber);
  if (!surah) return;
  const request = ++surahRequest;
  message('');
  stopAudio();
  resetAttempt();
  state.selected = surah;
  state.loading = true;
  state.loadError = false;
  if (openQuest) state.activeTab = 'quest';
  renderTabs();
  renderLibrary();
  renderQuest();

  try {
    const verses = await loadVerses(surahNumber);
    if (request !== surahRequest) return;
    state.verses = verses;
    const nextUnmemorized = verses.findIndex((verse) => !state.progress.verses[getVerseKey(surahNumber, verse.number)]);
    state.index = Number.isInteger(verseIndex) && verseIndex >= 0 && verseIndex < verses.length
      ? verseIndex : Math.max(0, nextUnmemorized);
    saveSettings();
  } catch {
    if (request === surahRequest) state.loadError = true;
  } finally {
    if (request === surahRequest) {
      state.loading = false;
      renderQuest();
    }
  }
}

async function openMission(surahNumber) {
  const { stops } = getJourney(state.progress, state.surahs);
  const stop = stops.find((item) => item.surahNumber === surahNumber);
  if (!stop) return;
  state.mode = 'study';
  await selectSurah(surahNumber, stop.nextVerseIndex);
  if (state.activeTab === 'quest' && state.selected?.number === surahNumber) {
    quest.querySelector('[data-verse-prompt]')?.focus();
  }
}

function moveVerse(step) {
  const index = state.index + step;
  if (index < 0 || index >= state.verses.length) return;
  message('');
  stopAudio();
  resetAttempt();
  state.index = index;
  saveSettings();
  renderQuest();
  quest.querySelector('[data-verse-prompt]')?.focus({ preventScroll: true });
}

async function selectReview(key) {
  const due = getDueReviews(state.progress);
  const requested = due.find((item) => item.key === key) || due[0];
  const request = ++reviewRequest;
  state.reviewKey = requested?.key || null;
  state.reviewVerse = null;
  state.reviewRevealed = false;
  state.reviewError = false;
  state.reviewLoading = !!requested;
  renderReview();
  renderGuide();
  if (!requested) return;

  const [surahNumber, verseNumber] = requested.key.split(':').map(Number);
  try {
    const verses = await loadVerses(surahNumber);
    if (request !== reviewRequest) return;
    state.reviewVerse = verses.find((verse) => verse.number === verseNumber);
    state.reviewError = !state.reviewVerse;
  } catch {
    if (request === reviewRequest) state.reviewError = true;
  } finally {
    if (request === reviewRequest) {
      state.reviewLoading = false;
      renderReview();
      renderGuide();
    }
  }
}

function showTab(tab) {
  message('');
  state.guideMoment = null;
  state.activeTab = tab;
  if (tab !== 'quest') stopAudio();
  if (tab === 'review') {
    selectReview(state.reviewKey);
  }
  if (tab === 'journey') renderJourney();
  renderTabs();
  renderSummary();
}

function showCrown() {
  if (state.activeTab !== 'journey') showTab('journey');
  queueCrownPaint();
  crownPanel.focus();
}

function applyResult(result) {
  state.progress = result.progress;
  const persisted = writeStorage(PROGRESS_KEY, state.progress);
  renderSummary();
  renderLibrary();
  renderJourney();
  return persisted;
}

function submitPractice(quality) {
  const verse = currentVerse();
  if (!state.revealed || !verse || state.attempt) return;
  if (quality < 3) {
    state.attempt = 'أعد قراءة الآية ثم سمّعها مجددًا.';
    state.guideMoment = 'encouragement';
  } else {
    const key = getVerseKey(state.selected.number, verse.number);
    const result = recordPractice(state.progress, key, quality);
    if (result.status === 'saved') {
      state.latestGem = getGemIndex(state.surahs, key);
      const persisted = applyResult(result);
      const { stops } = getJourney(state.progress, state.surahs);
      const mission = stops.find((stop) => stop.surahNumber === state.selected.number && stop.complete);
      state.attempt = mission ? `أضأت جوهرة ونلت نجمة سورة ${mission.nameAr}!`
        : `أضأت جوهرة في تاجك وربحت ${number(result.pointsEarned)} نقطة!`;
      state.attemptResult = mission ? 'mission' : 'saved';
      state.guideMoment = 'success';
      if (!persisted) message('التقدّم محفوظ خلال هذه الجلسة فقط. التخزين في المتصفح غير متاح.');
      else if (result.dailyGoalCompleted) message('أكملت تحدّي اليوم! حصلت على ٥٠ نقطة إضافية.');
    } else {
      state.attempt = 'هذه الآية ضمن محفوظاتك.';
      state.attemptResult = 'already';
    }
  }
  renderQuest();
  quest.querySelector('[data-next-step], [data-action="repeat-practice"]')?.focus({ preventScroll: true });
}

function submitReview(quality) {
  if (!state.reviewRevealed || !state.reviewKey) return;
  const result = recordReview(state.progress, state.reviewKey, quality);
  if (result.status === 'saved') {
    const persisted = applyResult(result);
    state.guideMoment = quality >= 3 ? 'reviewSuccess' : 'encouragement';
    if (!persisted) message('التقدّم محفوظ خلال هذه الجلسة فقط. التخزين في المتصفح غير متاح.');
    else if (result.dailyGoalCompleted) message('أكملت تحدّي اليوم!');
    else if (quality >= 3) message(`تمت المراجعة. ربحت ${number(result.pointsEarned)} نقاط.`);
    else message('ما زالت الآية مستحقة. اقرأها ثم حاول مجددًا.');
  }
  selectReview(quality < 3 ? state.reviewKey : null);
}

async function initialize() {
  state.loading = true;
  state.loadError = false;
  renderJourney();
  renderQuest();
  try {
    state.surahs = await readData('surahs.json');
    const preferred = state.surahs.find((entry) => entry.number === storedSettings?.surah);
    const initialSurah = preferred || state.surahs.find((entry) => entry.number === 112) || state.surahs[0];
    if (!initialSurah) throw new Error('No surahs');
    await selectSurah(initialSurah.number, preferred ? storedSettings.verseIndex : undefined, false);
  } catch {
    state.loading = false;
    state.loadError = true;
    renderQuest();
  }
  renderSummary();
  renderJourney();
}

search.addEventListener('input', renderLibrary);
library.addEventListener('click', (event) => {
  const button = event.target.closest('[data-surah]');
  if (!button) return;
  state.mode = 'study';
  selectSurah(Number(button.dataset.surah)).then(() => {
    if (state.activeTab === 'quest') quest.querySelector('[data-verse-prompt]')?.focus();
  });
});
journeyTab.addEventListener('click', () => showTab('journey'));
questTab.addEventListener('click', () => showTab('quest'));
reviewTab.addEventListener('click', () => showTab('review'));
libraryTab.addEventListener('click', () => showTab('library'));

journey.addEventListener('click', (event) => {
  const mission = event.target.closest('[data-mission]');
  if (mission) {
    openMission(Number(mission.dataset.mission));
    return;
  }
  const companion = event.target.closest('[data-companion]');
  if (companion && Object.hasOwn(COMPANIONS, companion.dataset.companion)) {
    state.companion = companion.dataset.companion;
    saveSettings();
    renderJourney();
    companionOptions.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'choose-companion') companionOptions.querySelector('[aria-pressed="true"]')?.focus();
  if (action === 'view-crown') showCrown();
  if (action === 'open-library') showTab('library');
  if (action === 'retry-journey') initialize();
});

quest.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  switch (button?.dataset.action) {
    case 'prev': moveVerse(-1); break;
    case 'next': moveVerse(1); break;
    case 'return-journey':
      showTab('journey');
      journey.querySelector('.hero-actions button')?.focus();
      break;
    case 'play': playOrPause(); break;
    case 'view-crown': showCrown(); break;
    case 'retry-quest':
      if (state.selected) selectSurah(state.selected.number);
      else initialize();
      break;
    case 'study':
    case 'practice':
      if (state.mode === button.dataset.action) break;
      stopAudio();
      state.mode = button.dataset.action;
      resetAttempt();
      renderQuest();
      quest.querySelector(`[data-action="${state.mode}"]`)?.focus({ preventScroll: true });
      break;
    case 'reveal-practice':
      state.revealed = true;
      renderQuest();
      quest.querySelector('[data-verse-prompt]')?.focus({ preventScroll: true });
      break;
    case 'repeat-practice':
      resetAttempt();
      renderQuest();
      quest.querySelector('[data-verse-prompt]')?.focus({ preventScroll: true });
      break;
    case 'grade-practice': submitPractice(Number(button.dataset.quality)); break;
    default: break;
  }
});

quest.addEventListener('change', (event) => {
  if (event.target.id !== 'reciter-select' || !Object.hasOwn(RECITERS, event.target.value)) return;
  stopAudio();
  state.reciter = event.target.value;
  saveSettings();
  updateAudioButton();
});

review.addEventListener('click', (event) => {
  const choice = event.target.closest('[data-review]');
  if (choice) {
    state.guideMoment = null;
    selectReview(choice.dataset.review);
    return;
  }
  const button = event.target.closest('[data-action]');
  switch (button?.dataset.action) {
    case 'go-to-quest': showTab('quest'); break;
    case 'retry-review': selectReview(state.reviewKey); break;
    case 'reveal-review':
      state.reviewRevealed = true;
      state.guideMoment = null;
      renderReview();
      renderGuide();
      review.querySelector('[data-verse-prompt]')?.focus({ preventScroll: true });
      break;
    case 'grade-review': submitReview(Number(button.dataset.quality)); break;
    default: break;
  }
});

for (const type of ['play', 'pause', 'ended', 'error']) audio.addEventListener(type, updateAudioButton);

if ('ResizeObserver' in window) new ResizeObserver(queueCrownPaint).observe(crownCanvas);
else window.addEventListener('resize', queueCrownPaint);

window.addEventListener('storage', (event) => {
  if (event.key !== PROGRESS_KEY) return;
  state.progress = normalizeProgress(event.newValue);
  renderSummary();
  renderLibrary();
  renderJourney();
  renderQuest();
  if (state.activeTab === 'review') selectReview(state.reviewKey);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  renderSummary();
  if (state.activeTab === 'journey') renderJourney();
  if (state.activeTab === 'review' && !state.reviewRevealed) selectReview(state.reviewKey);
});

renderTabs();
initialize();
