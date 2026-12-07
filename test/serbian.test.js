import { describe, it, expect } from 'vitest';
import {
  toLatin, toCyr, normalize, checkAnswer, checkRu, schedule, newCard, DAY, MIN, dueCards, addActivity, liveStreak,
  todayPts, lessonPoints, POINTS, buildWordSession, lessonState, nextLesson, indexWords, audioId, audioItems,
  parseYouTube, embedUrl, dueLabel, memoryStats,
} from '../src/lib/serbian.js';

describe('азбуки', () => {
  it('кириллица → латиница', () => {
    expect(toLatin('Љубав и њива, џем, ђак, ћуфта, чај, шума, жаба')).toBe('Ljubav i njiva, džem, đak, ćufta, čaj, šuma, žaba');
    expect(toLatin('ЉУБАВ')).toBe('LJUBAV');
    expect(toLatin('Џак')).toBe('Džak');
  });
  it('латиница → кириллица, с диграфами', () => {
    expect(toCyr('ljubav')).toBe('љубав');
    expect(toCyr('Njegoš')).toBe('његош');
    expect(toCyr('džem')).toBe('џем');
    expect(toCyr('djak')).toBe('ђак');
    expect(toCyr('kafu')).toBe('кафу');
  });
  it('туда и обратно', () => {
    const s = 'добар дан, хвала, молим, ћевапи, љубазан, њушка, џеп, ђеврек';
    expect(toCyr(toLatin(s))).toBe(s);
  });
});

describe('проверка ответов', () => {
  it('принимает любую азбуку, регистр и знаки', () => {
    expect(checkAnswer('Кафу!', ['кафу'])).toBe('ok');
    expect(checkAnswer(' kafu ', ['кафу'])).toBe('ok');
    expect(checkAnswer('Dobar dan', 'Добар дан.')).toBe('ok');
  });
  it('«почти», если ошибка только в č ć š ž đ', () => {
    expect(checkAnswer('cevapi', 'ћевапи')).toBe('almost');
    expect(checkAnswer('suma', 'шума')).toBe('almost');
    expect(checkAnswer('kuca', 'кућа')).toBe('almost');
  });
  it('неверно', () => {
    expect(checkAnswer('кафа', ['кафу'])).toBe('wrong');
    expect(checkAnswer('', ['кафу'])).toBe('wrong');
  });
  it('ударения не мешают', () => {
    expect(normalize('ра̏чун')).toBe('рачун');
  });
  it('русский ответ с вариантами', () => {
    expect(checkRu('Счёт', 'счёт (в кафе)')).toBe('ok');
    expect(checkRu('домой', 'дом / домой')).toBe('ok');
    expect(checkRu('кот', 'дом / домой')).toBe('wrong');
  });
});

describe('интервальное повторение', () => {
  const t0 = Date.UTC(2026, 11, 7);
  it('новая карточка: снова — минута, помню — день, легко — 4 дня', () => {
    const c = newCard(t0);
    expect(schedule(c, 1, t0).due).toBe(t0 + MIN);
    expect(schedule(c, 2, t0).due).toBe(t0 + 8 * MIN);
    expect(schedule(c, 3, t0).due).toBe(t0 + DAY);
    expect(schedule(c, 4, t0).due).toBe(t0 + 4 * DAY);
  });
  it('интервалы растут, ошибка сбрасывает', () => {
    let c = schedule(newCard(t0), 3, t0);
    c = schedule(c, 3, t0);
    expect(c.ivl).toBe(3);
    c = schedule(c, 3, t0);
    expect(c.ivl).toBeGreaterThanOrEqual(7);
    const lapse = schedule(c, 1, t0);
    expect(lapse.ivl).toBe(0);
    expect(lapse.lapses).toBe(1);
    expect(lapse.ease).toBeLessThan(c.ease);
  });
  it('очередь к повтору и статистика', () => {
    const cards = { a: { due: t0 - 10, ivl: 1 }, b: { due: t0 + DAY, ivl: 30 }, c: { due: t0 - 100, ivl: 2 } };
    expect(dueCards(cards, t0)).toEqual(['c', 'a']);
    expect(memoryStats(cards)).toEqual({ total: 3, strong: 1, shaky: 2 });
  });
  it('подписи интервалов', () => {
    expect(dueLabel(MIN)).toBe('1 мин');
    expect(dueLabel(DAY)).toBe('1 день');
    expect(dueLabel(3 * DAY)).toBe('3 дня');
    expect(dueLabel(9 * DAY)).toBe('9 дней');
  });
});

describe('баллы и серия', () => {
  it('серия растёт по дням, цель дня копится', () => {
    let p = addActivity({}, 30, '2026-12-01');
    p = addActivity(p, 10, '2026-12-01');
    expect(p.streak).toBe(1);
    expect(todayPts(p, '2026-12-01')).toBe(40);
    p = addActivity(p, 5, '2026-12-02');
    expect(p.streak).toBe(2);
    expect(p.points).toBe(45);
    expect(todayPts(p, '2026-12-02')).toBe(5);
  });
  it('один пропущенный день в неделю прощается', () => {
    let p = addActivity({}, 1, '2026-12-01');
    p = addActivity(p, 1, '2026-12-03');
    expect(p.streak).toBe(2);
    p = addActivity(p, 1, '2026-12-05'); // второй пропуск за неделю — серия сначала
    expect(p.streak).toBe(1);
  });
  it('живая серия обнуляется после долгого перерыва', () => {
    const p = addActivity({}, 1, '2026-12-01');
    expect(liveStreak(p, '2026-12-02')).toBe(1);
    expect(liveStreak(p, '2026-12-06')).toBe(0);
  });
  it('баллы за урок', () => {
    expect(lessonPoints('words', 0)).toBe(POINTS.words + POINTS.perfect);
    expect(lessonPoints('rule', 2)).toBe(POINTS.rule);
  });
});

const W = (sr, ru) => ({ sr, ru });
const words = [W('кафа', 'кофе'), W('чај', 'чай'), W('вода', 'вода'), W('сок', 'сок'), W('пиво', 'пиво'), W('вино', 'вино')];
const pack = {
  id: 't', modules: [{ id: 'm', lessons: [
    { id: 'l1', type: 'words', words },
    { id: 'l2', type: 'rule', exercises: [] },
    { id: 'l3', type: 'dialog', lines: [], roles: {} },
  ] }],
};

describe('сессии и уроки', () => {
  it('урок слов: знакомство с каждым, варианты без дублей, пары и письмо', () => {
    let seed = 1;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const steps = buildWordSession(words, words, rnd);
    expect(steps.filter((s) => s.kind === 'intro')).toHaveLength(words.length);
    steps.filter((s) => s.options).forEach((s) => {
      expect(new Set(s.options).size).toBe(s.options.length);
      expect(s.options).toContain(s.kind === 'ru2sr' ? s.w.sr : s.w.ru);
    });
    expect(steps.some((s) => s.kind === 'match')).toBe(true);
    expect(steps.filter((s) => s.kind === 'type')).toHaveLength(3);
    // знакомство идёт раньше заданий на это слово
    const firstIntro = steps.findIndex((s) => s.kind === 'intro' && s.w.sr === 'кафа');
    const firstTask = steps.findIndex((s) => s.kind !== 'intro' && s.w?.sr === 'кафа');
    expect(firstIntro).toBeLessThan(firstTask);
  });
  it('уроки открываются по порядку', () => {
    expect(lessonState(pack, {})).toEqual({ l1: 'current', l2: 'locked', l3: 'locked' });
    expect(lessonState(pack, { l1: {} })).toEqual({ l1: 'done', l2: 'current', l3: 'locked' });
    expect(nextLesson(pack, { l1: {}, l2: {} }).id).toBe('l3');
    expect(nextLesson(pack, { l1: {}, l2: {}, l3: {} })).toBe(null);
  });
  it('словарь всех паков без повторов', () => {
    const idx = indexWords([pack, { id: 'u', modules: [{ id: 'x', lessons: [{ id: 'y', type: 'words', words: [W('Кафа', 'кофе')] }] }] }]);
    expect(idx.size).toBe(words.length);
    expect(idx.get('кафа').pack).toBe('t');
  });
});

describe('озвучка и видео', () => {
  it('id файла стабилен и зависит от голоса', () => {
    expect(audioId('кафа')).toBe(audioId(' кафа '));
    expect(audioId('кафа', 'f')).not.toBe(audioId('кафа', 'm'));
    expect(audioId('кафа')).toMatch(/^[0-9a-f]{8}$/);
  });
  it('собирает слова, примеры, реплики диалогов разными голосами', () => {
    const p = { modules: [{ lessons: [
      { words: [{ sr: 'кафа', ru: 'кофе', ex: ['Једна кафа.', 'Один кофе.'] }] },
      { roles: { A: 'Ана', B: 'Конобар' }, lines: [{ r: 'A', sr: 'Здраво!' }, { r: 'B', sr: 'Изволите?' }] },
    ] }], talk: [{ topic: 'x', q: [{ sr: 'Одакле си?' }] }] };
    const items = audioItems([p]);
    const list = [...items.values()];
    expect(list.map((x) => x.text)).toEqual(['кафа', 'Једна кафа.', 'Здраво!', 'Изволите?', 'Одакле си?']);
    expect(list.find((x) => x.text === 'Изволите?').voice).toBe('m');
  });
  it('ссылки YouTube', () => {
    expect(parseYouTube('https://www.youtube.com/watch?v=H0HvraF8hl8')).toMatchObject({ kind: 'video', id: 'H0HvraF8hl8' });
    expect(parseYouTube('https://youtu.be/qx65_qkmDD0')).toMatchObject({ kind: 'video', id: 'qx65_qkmDD0' });
    expect(parseYouTube('https://www.youtube.com/playlist?list=PLeanZtwWD70DtuOFdmooTWFB3lTdaqAGP')).toEqual({ kind: 'playlist', id: 'PLeanZtwWD70DtuOFdmooTWFB3lTdaqAGP' });
    expect(parseYouTube('просто текст')).toBe(null);
    expect(embedUrl({ kind: 'video', id: 'abc' })).toContain('youtube-nocookie.com/embed/abc');
  });
});

describe('правила и смешанная тренировка', () => {
  const ex = (n) => Array.from({ length: n }, (_, i) => ({ q: `q${i} ___`, a: [`a${i}`] }));
  const packs = [{ id: 'x', modules: [{ id: 'x-01', lessons: [
    { id: 'x-01-w1', type: 'words', words: [] },
    { id: 'x-01-r1', type: 'rule', title: 'Р1', exercises: ex(10) },
  ] }, { id: 'x-02', lessons: [{ id: 'x-02-r1', type: 'rule', title: 'Р2', exercises: ex(10) }] }] }];
  it('ruleList собирает только правила', async () => {
    const { ruleList } = await import('../src/lib/serbian.js');
    expect(ruleList(packs).map((r) => r.lesson.id)).toEqual(['x-01-r1', 'x-02-r1']);
  });
  it('тренировка только из пройденных', async () => {
    const { buildDrill } = await import('../src/lib/serbian.js');
    expect(buildDrill(packs, {})).toBe(null);
    const d = buildDrill(packs, { 'x-01-r1': {} });
    expect(d.type).toBe('drill');
    expect(d.exercises.length).toBe(10);
    expect(d.exercises.every((e) => e.from === 'Р1' && e.rule.id === 'x-01-r1')).toBe(true);
    const d2 = buildDrill(packs, { 'x-01-r1': {}, 'x-02-r1': {} });
    expect(d2.exercises.length).toBe(12);
  });
  it('баллы за тренировку', async () => {
    const { lessonPoints, POINTS } = await import('../src/lib/serbian.js');
    expect(lessonPoints('drill', 0)).toBe(POINTS.drill + POINTS.perfect);
    expect(lessonPoints('drill', 2)).toBe(POINTS.drill);
  });
});
