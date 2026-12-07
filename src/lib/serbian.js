// Сербский: азбуки, проверка ответов, интервальное повторение, баллы, сборка сессий.
// Чистые функции без Firestore — их проверяют тесты.

/* ---------- Азбуки ---------- */

const C2L = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj',
  м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č',
  џ: 'dž', ш: 'š',
};

// Кириллица → латиница (однозначно, буква в букву).
export function toLatin(s = '') {
  let out = '';
  for (const ch of s) {
    const low = ch.toLowerCase();
    const l = C2L[low];
    if (l === undefined) { out += ch; continue; }
    if (ch === low) { out += l; continue; }
    // заглавная: Љ → Lj (в начале слова), ЉУБАВ → LJUBAV (внутри капса)
    out += l.length > 1 ? l[0].toUpperCase() + l.slice(1) : l.toUpperCase();
  }
  return out.replace(/(Lj|Nj|Dž)(?=[A-ZČĆĐŠŽ])/g, (m) => m.toUpperCase());
}

const L2C = Object.fromEntries(Object.entries(C2L).map(([c, l]) => [l, c]));
const DIGRAPHS = ['lj', 'nj', 'dž', 'dj'];

// Латиница → кириллица. «dj» тоже читаем как «ђ» — так пишут без диакритики.
export function toCyr(s = '') {
  const low = s.toLowerCase();
  let out = '';
  for (let i = 0; i < low.length; i++) {
    const two = low.slice(i, i + 2);
    if (DIGRAPHS.includes(two)) { out += two === 'dj' ? 'ђ' : L2C[two]; i++; continue; }
    out += L2C[low[i]] ?? low[i];
  }
  return out;
}

export const hasCyr = (s = '') => /[а-яђјљњћџ]/i.test(s);

/* ---------- Проверка ответов ---------- */

const PUNCT = /[.,!?;:«»"„“”'’()\-–—…]/g;

// К виду для сравнения: кириллица, нижний регистр, без знаков и лишних пробелов.
export function normalize(s = '') {
  return toCyr(String(s).trim()).replace(/[ѐѝ]/g, (c) => (c === 'ѐ' ? 'е' : 'и'))
    .normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC') // знаки ударения
    .replace(PUNCT, ' ').replace(/\s+/g, ' ').trim();
}

// Без «умных» букв: ч/ћ → ц, ш → с, ж → з, ђ → дј, џ → дж — так пишут на телефоне без раскладки.
const LOOSE = { ч: 'ц', ћ: 'ц', ш: 'с', ж: 'з', ђ: 'дј', џ: 'дз' };
const loose = (s) => normalize(s).replace(/[чћшжђџ]/g, (c) => LOOSE[c]);

// 'ok' | 'almost' (ошибка только в ч/ћ/ш/ж/ђ) | 'wrong'
export function checkAnswer(input, answers) {
  const list = Array.isArray(answers) ? answers : [answers];
  const n = normalize(input);
  if (!n) return 'wrong';
  if (list.some((a) => normalize(a) === n)) return 'ok';
  const l = loose(input);
  if (list.some((a) => loose(a) === l)) return 'almost';
  return 'wrong';
}

// Русский ответ: «кофе» = «Кофе!», ё = е; варианты через «/» или «,» в переводе.
export function ruVariants(ru = '') {
  const base = ru.replace(/\(.*?\)/g, '');
  return base.split(/[\/,;]/).map((x) => normRu(x)).filter(Boolean);
}
export const normRu = (s = '') => s.toLowerCase().replace(/ё/g, 'е').replace(PUNCT, ' ').replace(/\s+/g, ' ').trim();
export function checkRu(input, ru) {
  const n = normRu(input);
  return n && (ruVariants(ru).includes(n) || normRu(ru) === n) ? 'ok' : 'wrong';
}

/* ---------- Интервальное повторение (по мотивам SM-2 / Anki) ---------- */

export const MIN = 60 * 1000;
export const DAY = 24 * 60 * MIN;
// оценки: 1 снова, 2 трудно, 3 помню, 4 легко
export const GRADES = [
  { g: 1, label: 'Снова' }, { g: 2, label: 'Трудно' }, { g: 3, label: 'Помню' }, { g: 4, label: 'Легко' },
];

export function newCard(now = Date.now()) {
  return { due: now, ivl: 0, ease: 2.5, reps: 0, lapses: 0, seen: now };
}

// Следующее состояние карточки. ivl — в днях (0 = ещё учим, повтор через минуты).
export function schedule(card, grade, now = Date.now()) {
  const c = { ease: 2.5, ivl: 0, reps: 0, lapses: 0, ...card };
  let { ease, ivl, reps, lapses } = c;
  if (grade === 1) {
    return { ...c, ease: Math.max(1.3, ease - 0.2), ivl: 0, reps: 0, lapses: reps > 0 ? lapses + 1 : lapses, due: now + MIN, last: now };
  }
  if (grade === 2) {
    if (reps === 0) return { ...c, ease: Math.max(1.3, ease - 0.15), due: now + 8 * MIN, last: now };
    ivl = Math.max(1, Math.round(ivl * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (grade === 3) {
    ivl = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(ivl + 1, Math.round(ivl * ease));
  } else {
    ivl = reps === 0 ? 4 : Math.max(ivl + 2, Math.round(ivl * ease * 1.3));
    ease += 0.15;
  }
  ivl = Math.min(ivl, 365);
  return { ...c, ease, ivl, reps: reps + 1, lapses, due: now + ivl * DAY, last: now };
}

export function dueLabel(ms) {
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} мин`;
  if (ms < DAY) return `${Math.round(ms / (60 * MIN))} ч`;
  const d = Math.round(ms / DAY);
  if (d < 31) return `${d} ${plural(d, 'день', 'дня', 'дней')}`;
  return `${Math.round(d / 30)} мес`;
}

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

// Карточки к повтору сейчас: просроченные первыми, самые «старые» — раньше.
export function dueCards(cards = {}, now = Date.now()) {
  return Object.entries(cards).filter(([, c]) => c && c.due <= now).sort((a, b) => a[1].due - b[1].due).map(([k]) => k);
}
// Слово «держится», если интервал ≥ 21 дня; «шатается» — учили, но интервал короткий.
export function memoryStats(cards = {}) {
  let strong = 0, shaky = 0, total = 0;
  Object.values(cards).forEach((c) => { if (!c) return; total++; if (c.ivl >= 21) strong++; else if (c.ivl < 3) shaky++; });
  return { total, strong, shaky };
}

/* ---------- Баллы, серия, цель дня ---------- */

export const POINTS = { words: 30, rule: 50, dialog: 40, drill: 20, video: 10, test: 100, review: 1, perfect: 10, streak: 5 };
export const DEFAULT_GOAL = 50;

export function dayKeyOf(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / DAY);

// Записать активность дня: баллы, серия (пропуск одного дня раз в неделю прощается).
export function addActivity(progress = {}, pts, day = dayKeyOf()) {
  const p = { points: 0, streak: 0, lastDay: null, today: { day, pts: 0 }, freezeAt: null, ...progress };
  let { streak, lastDay, freezeAt } = p;
  if (lastDay !== day) {
    const gap = lastDay ? daysBetween(lastDay, day) : null;
    const freezeOk = !freezeAt || daysBetween(freezeAt, day) >= 7;
    if (gap === 1) streak += 1;
    else if (gap === 2 && freezeOk) { streak += 1; freezeAt = day; }
    else streak = 1;
    lastDay = day;
  }
  const today = p.today?.day === day ? p.today.pts : 0;
  return { ...p, points: (p.points || 0) + pts, streak, lastDay, freezeAt, today: { day, pts: today + pts } };
}
// Серия на сегодня: если вчера/сегодня не занимались (с учётом заморозки) — 0.
export function liveStreak(progress = {}, day = dayKeyOf()) {
  if (!progress.lastDay) return 0;
  const gap = daysBetween(progress.lastDay, day);
  const freezeOk = !progress.freezeAt || daysBetween(progress.freezeAt, day) >= 7;
  return gap <= 1 || (gap === 2 && freezeOk) ? progress.streak || 0 : 0;
}
export const todayPts = (progress = {}, day = dayKeyOf()) => (progress.today?.day === day ? progress.today.pts : 0);

// Баллы за урок: база + без ошибок.
export function lessonPoints(type, mistakes) {
  return (POINTS[type] || 0) + (mistakes === 0 && (type === 'words' || type === 'rule' || type === 'drill') ? POINTS.perfect : 0);
}

/* ---------- Контент ---------- */

export const wordKey = (w) => normalize(w.sr);

// Плоский словарь всех паков: ключ → слово (+ откуда).
export function indexWords(packs) {
  const map = new Map();
  packs.forEach((pack) => pack.modules.forEach((m) => m.lessons.forEach((l) => {
    (l.words || []).forEach((w) => { const k = wordKey(w); if (!map.has(k)) map.set(k, { ...w, key: k, pack: pack.id, lesson: l.id }); });
  })));
  return map;
}

export const allLessons = (pack) => pack.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.id })));

// Урок открыт, если пройден предыдущий в паке (первый — всегда). В модуле — по порядку.
export function lessonState(pack, done = {}) {
  const list = allLessons(pack);
  const out = {};
  let open = true;
  list.forEach((l) => {
    out[l.id] = done[l.id] ? 'done' : open ? 'current' : 'locked';
    if (!done[l.id]) open = false;
  });
  return out;
}
// Пак можно проходить в любом порядке уроков модуля, но по умолчанию предлагаем следующий.
export const nextLesson = (pack, done = {}) => allLessons(pack).find((l) => !done[l.id]) || null;

/* ---------- Сборка упражнений ---------- */

// Все правила паков по порядку: { pack, module, lesson }.
export function ruleList(packs) {
  const out = [];
  for (const pack of packs) for (const m of pack.modules) for (const l of m.lessons) {
    if (l.type === 'rule') out.push({ pack, module: m, lesson: l });
  }
  return out;
}

// Смешанная тренировка: задания из пройденных правил поровну (при многих правилах — по 3 с каждого).
export const DRILL_SIZE = 12;
export function buildDrill(packs, done = {}, rnd = Math.random, size = DRILL_SIZE) {
  const rules = shuffle(ruleList(packs).filter((r) => done[r.lesson.id]), rnd);
  if (!rules.length) return null;
  const per = Math.max(3, Math.ceil(size / rules.length));
  const picked = [];
  for (const r of rules) {
    for (const e of shuffle(r.lesson.exercises, rnd).slice(0, per)) picked.push({ ...e, from: r.lesson.title, rule: r.lesson });
    if (picked.length >= size) break;
  }
  return { id: 'drill', type: 'drill', title: 'Смешанная тренировка', exercises: shuffle(picked, rnd).slice(0, size) };
}

export function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pickOthers = (pool, w, n, field, rnd) => {
  const seen = new Set([normRu(w[field]), normalize(w[field])]);
  const out = [];
  for (const x of shuffle(pool, rnd)) {
    const v = field === 'ru' ? normRu(x.ru) : normalize(x.sr);
    if (seen.has(v)) continue;
    seen.add(v); out.push(x[field]);
    if (out.length >= n) break;
  }
  return out;
};

// Сессия урока слов: знакомство по 3–4 слова, затем закрепление, в конце — пары и письмо.
// pool — другие слова (для неправильных вариантов).
export function buildWordSession(words, pool = [], rnd = Math.random) {
  const others = pool.length >= 8 ? pool : [...pool, ...words];
  const steps = [];
  const chunks = [];
  for (let i = 0; i < words.length; i += 4) chunks.push(words.slice(i, i + 4));
  chunks.forEach((chunk) => {
    chunk.forEach((w) => steps.push({ kind: 'intro', w }));
    shuffle(chunk, rnd).forEach((w, i) => {
      const kind = ['sr2ru', 'listen', 'ru2sr'][i % 3];
      const field = kind === 'ru2sr' ? 'sr' : 'ru';
      steps.push({ kind, w, options: shuffle([w[field], ...pickOthers(others, w, 3, field, rnd)], rnd) });
    });
  });
  if (words.length >= 4) steps.push({ kind: 'match', pairs: shuffle(words, rnd).slice(0, 5) });
  shuffle(words, rnd).slice(0, Math.min(3, words.length)).forEach((w) => steps.push({ kind: 'type', w }));
  return steps;
}

// Упражнение на повторение: направление чередуем по числу повторов.
export function reviewKind(card = {}, i = 0) {
  const r = (card.reps || 0) + i;
  return ['sr2ru', 'ru2sr', 'listen'][r % 3];
}

/* ---------- Озвучка: id файла для готовых mp3 ---------- */

// Голоса: 'f' — женский, 'm' — мужской (в диалогах роли A и B разными голосами).
// Один и тот же хэш считает и браузер, и скрипт генерации (FNV-1a, 32 бита).
export function audioId(text, voice = 'f') {
  const s = `${voice}|${String(text).trim()}`;
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// Все фразы курса, которым нужна озвучка: [{ text, voice }].
export function audioItems(packs) {
  const out = new Map();
  const add = (text, voice = 'f') => { if (text && hasCyr(text)) out.set(audioId(text, voice), { text: text.trim(), voice }); };
  packs.forEach((p) => {
    p.modules.forEach((m) => m.lessons.forEach((l) => {
      (l.words || []).forEach((w) => { add(w.sr); if (w.ex) add(w.ex[0]); });
      (l.exercises || []).forEach((e) => add(e.q.replace('___', e.a[0])));
      const keys = Object.keys(l.roles || {});
      (l.lines || []).forEach((ln) => add(ln.sr, keys.indexOf(ln.r) % 2 ? 'm' : 'f'));
    }));
    (p.talk || []).forEach((t) => t.q.forEach((q) => add(q.sr)));
  });
  return out;
}

/* ---------- YouTube ---------- */

// Ссылка или id → { kind: 'video' | 'playlist', id }
export function parseYouTube(s = '') {
  const t = s.trim();
  const list = /[?&]list=([\w-]{10,})/.exec(t);
  const vid = /(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/.exec(t) || /^([\w-]{11})$/.exec(t);
  if (vid) return { kind: 'video', id: vid[1], list: list?.[1] || null };
  if (list) return { kind: 'playlist', id: list[1] };
  return null;
}
export function embedUrl(v) {
  if (v.kind === 'playlist') return `https://www.youtube-nocookie.com/embed/videoseries?list=${v.id}`;
  return `https://www.youtube-nocookie.com/embed/${v.id}?rel=0${v.start ? `&start=${v.start}` : ''}`;
}
