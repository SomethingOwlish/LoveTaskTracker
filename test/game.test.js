import { describe, it, expect } from 'vitest';
import {
  SPECIES, BY_ID, GIANTS, RARITY, newRun, economy, rewardsFor, taskReward, ensureShop, buy, sell, move, mergeAll,
  simulateRaid, giantOf, levelOf, teamSize, tick, START_COINS, DAILY_COINS, RAID_XP, DAILY_XP, BENCH_SIZE, BACK_SIZE, MAX_TEAM, reroll, bonds,
  fightCost, makePack, repack, rollShop, statsOf, placeOf, fits, normalizeRun, PACK_SIZE, imgOf, formOf,
} from '../src/game/engine.js';
import { existsSync } from 'node:fs';

const NONE = { coins: 0 };
const common = SPECIES.find((s) => s.rar === 'common').id;
const unit = (s, st = 1, u = Math.random().toString(36)) => ({ s, st, u });

describe('награды', () => {
  it('задача — 1 монета, с подзадачами — за каждую, важная/срочная +2', () => {
    expect(taskReward({})).toBe(1);
    expect(taskReward({ checklist: [1] })).toBe(1);
    expect(taskReward({ checklist: [1, 2, 3, 4, 5] })).toBe(5);
    expect(taskReward({ priorityMatrix: { importance: 3 } })).toBe(3);
    expect(taskReward({ priorityMatrix: { urgency: 1 } })).toBe(3);
    expect(taskReward({ priorityMatrix: { importance: 5, urgency: 2 }, checklist: [1, 2, 3, 4, 5] })).toBe(7);
    expect(taskReward({ priorityMatrix: { importance: -2, urgency: -1 } })).toBe(1);
  });
  it('закрыта в срок — +1, в том числе в день срока', () => {
    const d = (day, h) => new Date(2026, 10, day, h);
    expect(taskReward({ completedAt: d(17, 10), deadline: d(18, 23) })).toBe(2);
    expect(taskReward({ completedAt: d(18, 23), deadline: d(18, 23) })).toBe(2);
    expect(taskReward({ completedAt: d(19, 10), deadline: d(18, 23) })).toBe(1);
    expect(taskReward({ completedAt: d(17, 10) })).toBe(2);
  });
  it('неделя смены правил — задача по лучшему из старой и новой цены', () => {
    const at = (y, m, d) => ({ toMillis: () => new Date(y, m, d).getTime() });
    const t = (completedAt) => ({ id: 'a', assigneeUid: 'me', status: 'done', completedAt, checklist: [1, 2, 3], priorityMatrix: { importance: 4, urgency: 1 } });
    // старая: 3 + 2 (половина важности) + 1 срочная = 6; новая: 3 + 2 + 1 в срок = 6
    const big = { ...t(at(2026, 10, 17)), priorityMatrix: { importance: 6, urgency: 1 } }; // старая 3+3+1 = 7, новая 6
    expect(rewardsFor({ tasks: [big] }, 'me', new Date(2026, 10, 16)).coins).toBe(7);
    const small = { id: 'b', assigneeUid: 'me', status: 'done', completedAt: at(2026, 10, 17), deadline: at(2026, 10, 16) }; // старая 2, новая 1
    expect(rewardsFor({ tasks: [small] }, 'me', new Date(2026, 10, 16)).coins).toBe(2);
    const nextWeek = { ...small, completedAt: at(2026, 10, 24), deadline: at(2026, 10, 23) };
    expect(rewardsFor({ tasks: [nextWeek] }, 'me', new Date(2026, 10, 23)).coins).toBe(1);
  });
  const from = new Date(2026, 10, 16);
  const at = (d, h = 12) => ({ toMillis: () => new Date(2026, 10, d, h).getTime() });
  it('считает только свои закрытые задачи этой недели', () => {
    const tasks = [
      { id: 'a', assigneeUid: 'me', status: 'done', completedAt: at(17) },
      { id: 'b', assigneeUid: 'me', status: 'approved', completedAt: at(18), priorityMatrix: { importance: 2 } },
      { id: 'c', assigneeUid: 'me', status: 'done', completedAt: at(10) },
      { id: 'd', assigneeUid: 'you', status: 'done', completedAt: at(17) },
      { id: 'e', assigneeUid: 'me', status: 'open' },
      { id: 'f', assigneeUid: 'you', completedBy: 'me', status: 'done', completedAt: at(19), recurrence: 'daily', checklist: [{ done: true }, { done: true }] },
      { id: 'g', assigneeUid: 'me', completedBy: 'you', status: 'done', completedAt: at(19) },
    ];
    const r = rewardsFor({ tasks }, 'me', from);
    expect(r.coins).toBe(4 + 2 + 3); // +1 «в срок» каждой: срока нет
    expect(r.list.map((x) => x.id)).toEqual(['f', 'b', 'a']);
  });
  it('настроение — монета за день и +1 за всю неделю', () => {
    const mood = (uid, day) => ({ uid, day: `2026-11-${day}` });
    const some = rewardsFor({ moods: [mood('me', 16), mood('me', 17), mood('you', 18), mood('me', 15), mood('me', 23)] }, 'me', from);
    expect(some.mood).toEqual({ days: 2, pairDays: 0, coins: 2 });
    const all = rewardsFor({ moods: [16, 17, 18, 19, 20, 21, 22].map((d) => mood('me', d)) }, 'me', from);
    expect(all.mood).toEqual({ days: 7, pairDays: 0, coins: 8 });
  });
  it('настроение вместе — +2 за день, когда отметились оба', () => {
    const mood = (uid, day) => ({ uid, day: `2026-11-${day}` });
    const r = rewardsFor({ moods: [mood('me', 16), mood('you', 16), mood('me', 17), mood('you', 18), mood('you', 15), mood('me', 15)] }, 'me', from);
    expect(r.mood).toEqual({ days: 2, pairDays: 1, coins: 4 });
  });
  it('Мурмур — монета за просмотренное этой недели', () => {
    const media = [
      { id: 'm1', status: 'done', doneAt: at(17), doneBy: 'me', reviews: { me: 'Хорошо', you: '' } },
      { id: 'm2', status: 'done', doneAt: at(18), doneBy: 'you', ratings: { me: 4 } },
      { id: 'm3', status: 'done', doneAt: at(18), doneBy: 'you', ratings: { you: 5 } },
      { id: 'm4', status: 'done', doneAt: at(10), doneBy: 'me' },
      { id: 'm5', status: 'want' },
    ];
    expect(rewardsFor({ media }, 'me', from).media.coins).toBe(3);
    expect(rewardsFor({ media }, 'you', from).media.coins).toBe(2);
  });
  it('Мурмур — игра 10, серия ½ за неделю вниз', () => {
    const media = [
      { id: 'g', kind: 'game', status: 'done', doneAt: at(17), doneBy: 'me' },
      { id: 's', kind: 'series', status: 'want', epAt: { s1e1: at(16), s1e2: at(17), s1e3: at(18), s1e4: at(10) } },
      { id: 't', kind: 'series', status: 'want', epAt: { s2e1: new Date(2026, 10, 19).getTime() } },
    ];
    const r = rewardsFor({ media }, 'me', from).media;
    expect(r.episodes).toBe(4);
    expect(r.coins).toBe(10 + 2);
    expect(rewardsFor({ media: media.slice(1, 2) }, 'me', from).media.coins).toBe(1);
  });
  it('бюджет — монета за день, когда что-то внесено', () => {
    const tx = [
      { authorUid: 'me', createdAt: at(17, 9) },
      { authorUid: 'me', createdAt: at(17, 20), receiptId: 'rc1' },
      { authorUid: 'me', createdAt: at(19) },
      { authorUid: 'me', createdAt: at(19), recurringId: 'r', planned: true },
      { authorUid: 'me', createdAt: at(20), recurringId: 'r' },
      { authorUid: 'you', createdAt: at(21) },
      { authorUid: 'me', createdAt: at(12) },
    ];
    expect(rewardsFor({ tx }, 'me', from).budget).toEqual({ days: 2, receipts: 1, coins: 3 });
  });
});

describe('уровень и проценты', () => {
  it('команда растёт с уровнем до одиннадцати', () => {
    expect(teamSize(levelOf(0))).toBe(3);
    expect(teamSize(levelOf(1000))).toBe(MAX_TEAM);
    expect(MAX_TEAM).toBe(11);
  });
  it('новый день: проценты с накоплений и опыт за каждый прошедший день', () => {
    const run = newRun('2026-11-16', '2026-11-16');
    const rich = { coins: 23 } // 5 стартовых + 10 за день + 23 = 38 → +3, затем +10 за день → 51 → +5;
    const next = tick(run, rich, '2026-11-18');
    expect(next.interest).toBe(3 + 5);
    expect(next.xpDaily).toBe(4);
    expect(tick(next, rich, '2026-11-18')).toBe(next);
  });
});

describe('набор недели и лавка', () => {
  it('набор: 30 видов, цвета 18/9/3, слабость гиганта есть', () => {
    const g = giantOf('2026-11-16');
    const p = makePack('x', g);
    expect(new Set(p).size).toBe(PACK_SIZE);
    const by = (rar) => p.filter((id) => BY_ID[id].rar === rar).length;
    expect([by('common'), by('rare'), by('very_rare')]).toEqual([18, 9, 3]);
    expect(p.filter((id) => BY_ID[id].el === g.weak).length).toBeGreaterThanOrEqual(3);
  });
  it('лавка берёт только из набора; на первом уровне только зелёные', () => {
    const pack = makePack('y', null);
    const offers = Array.from({ length: 40 }, (_, i) => rollShop('s' + i, 1, pack)).flat();
    expect(offers.every((o) => pack.includes(o.s) && o.st === 1)).toBe(true);
    expect(offers.every((o) => BY_ID[o.s].rar === 'common')).toBe(true);
  });
  it('в выходные лавка предлагает ★3 только тех, что уже есть на ★3', () => {
    const run = newRun('2026-11-16', '2026-11-21');
    run.front[0] = unit(common, 3);
    const sat = ensureShop(run, 'me', '2026-11-21', 5);
    const wed = ensureShop(run, 'me', '2026-11-18', 5);
    const all = (r) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => ensureShop({ ...r, rerolls: k, shop: null }, 'me', r === run ? '2026-11-21' : '2026-11-18', 5).shop.offers);
    expect(sat.shop.offers.length).toBe(5);
    expect(all(run).filter((o) => o.st === 3).every((o) => o.s === common)).toBe(true);
    expect(all(run).some((o) => o.st === 3)).toBe(true);
    expect(wed.shop.offers.every((o) => o.st === 1)).toBe(true);
  });
  it('набор можно перебросить только до первой покупки', () => {
    const run = newRun('2026-11-16', '2026-11-16', 'me');
    const r2 = repack(run, 'me').run;
    expect(r2.pack).not.toEqual(run.pack);
    expect(repack({ ...run, spent: 1 }, 'me').error).toBeTruthy();
  });
  it('лавка детерминирована по дню и меняется после переброса', () => {
    const r = newRun('w');
    const a = ensureShop(r, 'me', '2026-11-18', 1);
    expect(ensureShop(r, 'me', '2026-11-18', 1).shop).toEqual(a.shop);
    const rr = reroll(a, economy(a, NONE)).run;
    expect(ensureShop(rr, 'me', '2026-11-18', 1).shop.key).not.toBe(a.shop.key);
  });
});

describe('редкость и размещение', () => {
  it('синие и фиолетовые сильнее зелёных при тех же базовых статах', () => {
    const sp = SPECIES.find((s) => s.rar === 'very_rare');
    expect(statsOf(sp, 1)[0]).toBeGreaterThan(sp.s[0][0]);
    expect(RARITY.very_rare.mult).toBeGreaterThan(RARITY.rare.mult);
  });
  it('у каждого вида есть место; стражи — строй, проводники — тыл', () => {
    SPECIES.forEach((s) => expect(['front', 'back', 'both']).toContain(placeOf(s)));
    const guard = SPECIES.find((s) => s.cls === 'guard');
    expect(fits(guard, 'front')).toBe(true);
    expect(fits(guard, 'back')).toBe(false);
  });
  it('не на своём месте особь бьёт слабее', () => {
    const g = giantOf('2026-11-16');
    const hunter = SPECIES.find((s) => s.cls === 'hunter' && placeOf(s) === 'front');
    const filler = SPECIES.find((s) => s.cls === 'guard' && s.el !== g.weak);
    const avg = (team) => { let s = 0; for (let i = 0; i < 20; i++) s += simulateRaid(team, g, 0, 'p' + i).dmg; return s / 20; };
    const good = avg({ front: [unit(hunter.id, 2), unit(filler.id, 2)], back: [] });
    const bad = avg({ front: [unit(filler.id, 2)], back: [unit(hunter.id, 2)] });
    expect(good).toBeGreaterThan(bad);
  });
});

describe('слияние и расстановка', () => {
  it('три одинаковых сливаются, остаётся та, что в строю', () => {
    let run = newRun('2026-11-16');
    run.shop = { key: 'x', offers: Array(5).fill({ s: common, st: 1 }) };
    run.front[0] = unit(common, 1, 'f');
    run = buy(run, economy(run, NONE), 0).run;
    run = buy(run, economy(run, NONE), 1).run;
    expect(run.front[0]).toMatchObject({ u: 'f', st: 2 });
    expect(economy(run, NONE).coins).toBe(START_COINS + DAILY_COINS - 2);
  });
  it('звёзды растут до ★6', () => {
    const run = newRun('w');
    run.front[0] = unit(common, 5); run.back[0] = unit(common, 5); run.bench[0] = unit(common, 5);
    expect(mergeAll(run).front[0].st).toBe(6);
    const six = newRun('w');
    six.front[0] = unit(common, 6); six.back[0] = unit(common, 6); six.bench[0] = unit(common, 6);
    expect(mergeAll(six).front[0].st).toBe(6);
    expect(mergeAll(six).back[0]).toBeTruthy();
  });
  it('скамейка на 10, тыл на 7; старый ран подтягивается', () => {
    const run = newRun('w');
    expect(run.bench).toHaveLength(BENCH_SIZE);
    expect(BENCH_SIZE).toBe(10);
    expect(run.back).toHaveLength(BACK_SIZE);
    const old = normalizeRun({ front: [null, null, null, null], back: Array(6).fill(null), bench: Array(8).fill(null) });
    expect(old.back).toHaveLength(7);
    expect(old.bench).toHaveLength(10);
  });
  it('в команду не больше мест, чем даёт уровень; продажа возвращает вложенное', () => {
    let run = newRun('w');
    SPECIES.slice(0, 4).forEach((s, i) => { run.bench[i] = unit(s.id); });
    const eco = economy(run, NONE);
    for (let i = 0; i < 3; i++) run = move(run, eco, { where: 'bench', i }, { where: i < 2 ? 'front' : 'back', i }).run;
    expect(move(run, eco, { where: 'bench', i: 3 }, { where: 'back', i: 3 }).error).toBeTruthy();
    expect(move(run, eco, { where: 'front', i: 0 }, { where: 'back', i: 2 }).error).toBeUndefined();
    const before = economy(run, NONE).coins;
    run = sell(run, 'front', 0).run;
    expect(economy(run, NONE).coins).toBe(before + RARITY[BY_ID[SPECIES[0].id].rar].cost);
  });
  it('лишние вылазки дорожают', () => {
    expect([0, 1, 2].map(fightCost)).toEqual([0, 3, 6]);
  });
});

describe('связи', () => {
  it('четыре вида связей и ступени', () => {
    const fire = SPECIES.filter((s) => s.el === 'fire').slice(0, 6).map((s) => unit(s.id));
    const b = bonds(fire);
    expect(b.find((x) => x.kind === 'el' && x.key === 'fire').tier).toBe(3);
    expect(new Set(b.map((x) => x.kind))).toEqual(new Set(['el', 'cl', 'fam', 'reg']));
  });
});

describe('вылазка на гиганта', () => {
  const team = (n, st = 1) => {
    const u = SPECIES.slice(30, 30 + n).map((s, i) => unit(s.id, st, 'u' + i));
    return { front: u.slice(0, 4), back: u.slice(4) };
  };
  it('все десять гигантов выходят по кругу', () => {
    const ids = new Set();
    let d = new Date(2026, 0, 5);
    for (let i = 0; i < 10; i++) { ids.add(giantOf(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`).id); d = new Date(d.getTime() + 7 * 864e5); }
    expect(ids.size).toBe(GIANTS.length);
  });
  it('детерминирована по seed, урон положительный, раундов не больше 12', () => {
    const g = giantOf('2026-11-16');
    const a = simulateRaid(team(6), g, 2, 's');
    expect(simulateRaid(team(6), g, 2, 's')).toEqual(a);
    expect(a.dmg).toBeGreaterThan(0);
    expect(a.rounds).toBeLessThanOrEqual(12);
    expect(a.frames.at(-1).kind).toBe('end');
    expect(a.frames.some((f) => f.kind === 'skill')).toBe(true);
  });
  it('звёзды и размер команды заметно поднимают урон', () => {
    const g = giantOf('2026-11-16');
    const avg = (t) => { let s = 0; for (let i = 0; i < 20; i++) s += simulateRaid(t, g, 3, 'x' + i).dmg; return s / 20; };
    expect(avg(team(9, 2))).toBeGreaterThan(avg(team(3, 1)) * 2);
  });
  it('пустой строй — вылазки нет', () => {
    expect(simulateRaid({ front: [], back: team(2).front }, giantOf('2026-11-16'), 0, 's').dmg).toBe(0);
  });
  it('гигант не бьёт своих детей', () => {
    const g = giantOf('2026-11-16');
    const kids = g.kids.slice(0, 4).map((id, i) => unit(id, 1, 'k' + i));
    const res = simulateRaid({ front: kids, back: [] }, g, 0, 's');
    expect(res.frames.some((f) => f.kind === 'hurt')).toBe(false);
  });
});

describe('смена недели', () => {
  const at = (y, m, d, h = 12) => ({ toMillis: () => new Date(y, m, d, h).getTime() });
  const prev = new Date(2026, 10, 23); // неделя после смены правил
  const data = {
    tasks: [
      { id: 'old', assigneeUid: 'me', status: 'done', completedAt: at(2026, 10, 20) },
      { id: 'new', assigneeUid: 'me', status: 'done', completedAt: at(2026, 10, 24) },
    ],
    moods: [{ uid: 'me', day: '2026-11-22' }, { uid: 'me', day: '2026-11-23' }],
    media: [{ id: 'm', status: 'done', doneAt: at(2026, 10, 21), doneBy: 'me' }],
    tx: [{ authorUid: 'me', createdAt: at(2026, 10, 22) }],
  };
  it('прошлые недели в монеты не попадают — архив можно удалять', () => {
    const all = rewardsFor(data, 'me', prev);
    const onlyThisWeek = rewardsFor({
      tasks: data.tasks.filter((t) => t.id === 'new'),
      moods: data.moods.filter((m) => m.day >= '2026-11-23'),
      media: [], tx: [],
    }, 'me', prev);
    expect(all).toEqual(onlyThisWeek);
    expect(all.coins).toBe(2 + 1); // задача в срок + день настроения
  });
  it('новый ран начинает с нуля, без денег прошлой недели', () => {
    const run = newRun('2026-11-23', '2026-11-23', 'me');
    expect(economy(run, NONE).coins).toBe(START_COINS + DAILY_COINS);
    expect(run.spent).toBe(0);
    expect(run.interest).toBe(0);
  });
  it('старт — 5 монет; ран, начатый до смены, остаётся с 8', () => {
    expect(START_COINS).toBe(5);
    expect(economy(newRun('2026-11-23'), NONE).coins).toBe(5 + DAILY_COINS);
    const { startCoins, ...old } = newRun('2026-11-16');
    expect(economy(old, NONE).coins).toBe(8 + DAILY_COINS);
  });
  it('10 монет за каждый день недели — и уже идущей неделе тоже', () => {
    expect(DAILY_COINS).toBe(10);
    const sat = { ...newRun('2026-12-07', '2026-12-07'), lastTick: '2026-12-12' };
    expect(economy(sat, NONE).coins).toBe(START_COINS + 6 * DAILY_COINS);
    const late = { ...newRun('2026-12-07', '2026-12-07'), lastTick: '2026-12-20' };
    expect(economy(late, NONE).coins).toBe(START_COINS + 7 * DAILY_COINS);
    const wed = tick(newRun('2026-12-07', '2026-12-07'), NONE, '2026-12-09');
    expect(wed.interest).toBe(1 + 2); // 15 к концу пн → +1, 26 к концу вт → +2
    expect(economy(wed, NONE).coins).toBe(START_COINS + 3 * DAILY_COINS + 3);
  });
  it('каждая вылазка даёт опыт', () => {
    const run = newRun('2026-12-07', '2026-12-07');
    const base = economy(run, NONE).xp;
    const fought = { ...run, fights: [{ day: '2026-12-07' }, { day: '2026-12-07' }] };
    expect(economy(fought, NONE).xp).toBe(base + 2 * RAID_XP);
    expect(economy(tick(fought, NONE, '2026-12-08'), NONE).xp).toBe(base + 2 * RAID_XP + DAILY_XP);
  });
});

describe('сербский в игре', () => {
  it('10 баллов за неделю — 1 монета', async () => {
    const { serbianRewards } = await import('../src/game/engine.js');
    const prog = { days: { '2026-11-29': 500, '2026-11-30': 37, '2026-12-03': 20 }, today: { day: '2026-12-06', pts: 15 } };
    expect(serbianRewards(prog, '2026-11-30')).toEqual({ points: 72, coins: 7 });
    expect(serbianRewards(null, '2026-11-30')).toEqual({ points: 0, coins: 0 });
    expect(serbianRewards({ days: { '2026-12-07': 9 } }, '2026-11-30').coins).toBe(0);
    const r = rewardsFor({ serbian: prog }, 'a', new Date(2026, 10, 30));
    expect(r.serbian.coins).toBe(7);
    expect(r.coins).toBe(7);
  });
});

describe('картинки и формы', () => {
  it('у каждой звезды ★1–★6 своя картинка и своё имя формы, картинки лежат в приложении', () => {
    SPECIES.forEach((sp) => {
      expect(sp.forms).toHaveLength(6);
      const imgs = [1, 2, 3, 4, 5, 6].map((st) => imgOf(sp, st));
      expect(new Set(imgs).size).toBe(6);
      imgs.forEach((src) => expect(existsSync(`public${src}`), src).toBe(true));
      expect(new Set([1, 2, 3, 4, 5, 6].map((st) => formOf(sp, st))).size).toBe(6);
    });
  });
});
