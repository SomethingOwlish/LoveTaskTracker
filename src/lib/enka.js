// Импорт билдов из Enka.Network: профиль → игровые аккаунты → сохранённые билды.
// Чистая логика (без React и Firestore), тесты в test/enka.test.js.
//
// Билд Enka превращаем в две вещи:
//  • поля «Развития» (уровень, созвездия/потенциал, таланты, оружие, статы, оценка
//    артефактов) — их можно сравнивать с целями из гайдов;
//  • card — всё для красивой карточки, уже с русскими названиями и ссылками на
//    картинки, чтобы карточке не нужен был словарь.
// В Firestore нельзя массивы в массивах — поэтому списки здесь из объектов.
import { GAMES } from './gacha.js';
import { emptyChar } from './gachaPlan.js';

export const ENKA_UI = 'https://enka.network/ui/';
export const ui = (path) => (path ? (/^https?:/.test(path) ? path : `${ENKA_UI}${path.replace(/^\/?(ui\/)?/, '').replace(/\.png$/, '')}.png`) : '');

// hoyo_type в профиле Enka. Неизвестные игры показываем, но не тащим.
export const HOYO_GAMES = { 0: 'genshin', 1: 'hsr', 2: 'zzz', 3: 'endfield' };
export const gameOfHoyo = (type) => HOYO_GAMES[type] || null;
// В каких играх «Развитие» умеет подтягивать билды
export const ENKA_GAMES = Object.values(HOYO_GAMES);

export const profileUrl = (user) => `https://enka.network/u/${encodeURIComponent(user)}/`;

let dictPromise = null;
export function loadEnkaDict() {
  if (!dictPromise) dictPromise = import('../gacha/enka.json').then((m) => m.default || m);
  return dictPromise;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();

/* ---------------- Список билдов аккаунта ---------------- */

// builds (ответ Enka: { avatarId: [build, …] }) → по персонажу варианты билдов.
// По умолчанию берём витрину (live): это самое свежее из игры; если её нет —
// последний сохранённый снимок.
export function listBuilds(raw) {
  return Object.entries(raw || {}).map(([avatarId, list]) => {
    const options = [...(list || [])]
      .filter((b) => b && b.avatar_data)
      .sort((a, b) => (a.live === b.live ? (b.id || 0) - (a.id || 0) : a.live ? -1 : 1))
      .map((b) => ({ id: String(b.id), name: b.live ? 'Витрина сейчас' : (b.name || `Билд ${b.id}`), live: !!b.live, data: b.avatar_data, image: b.image || '' }));
    return { avatarId: String(avatarId), options };
  }).filter((x) => x.options.length);
}

/* ---------------- Genshin ---------------- */

const GI_PROPS = {
  FIGHT_PROP_HP: ['HP'], FIGHT_PROP_HP_PERCENT: ['HP', 1], FIGHT_PROP_ATTACK: ['Сила атаки'], FIGHT_PROP_ATTACK_PERCENT: ['Сила атаки', 1],
  FIGHT_PROP_DEFENSE: ['Защита'], FIGHT_PROP_DEFENSE_PERCENT: ['Защита', 1], FIGHT_PROP_ELEMENT_MASTERY: ['Мастерство стихий'],
  FIGHT_PROP_CHARGE_EFFICIENCY: ['Восст. энергии', 1], FIGHT_PROP_CRITICAL: ['Шанс крита', 1], FIGHT_PROP_CRITICAL_HURT: ['Крит. урон', 1],
  FIGHT_PROP_HEAL_ADD: ['Бонус лечения', 1], FIGHT_PROP_PHYSICAL_ADD_HURT: ['Физ. урон', 1],
  FIGHT_PROP_FIRE_ADD_HURT: ['Пиро урон', 1], FIGHT_PROP_ELEC_ADD_HURT: ['Электро урон', 1], FIGHT_PROP_WATER_ADD_HURT: ['Гидро урон', 1],
  FIGHT_PROP_GRASS_ADD_HURT: ['Дендро урон', 1], FIGHT_PROP_WIND_ADD_HURT: ['Анемо урон', 1], FIGHT_PROP_ROCK_ADD_HURT: ['Гео урон', 1],
  FIGHT_PROP_ICE_ADD_HURT: ['Крио урон', 1], FIGHT_PROP_BASE_ATTACK: ['Базовая атака'],
};
// fightPropMap: id → итоговое значение (доли, не проценты)
const GI_FIGHT = { hp: 2000, atk: 2001, def: 2002, em: 28, er: 23, cr: 20, cd: 22 };
const GI_DMG = { Fire: 40, Electric: 41, Water: 42, Grass: 43, Wind: 44, Rock: 45, Ice: 46 };
const GI_SLOTS = ['EQUIP_BRACER', 'EQUIP_NECKLACE', 'EQUIP_SHOES', 'EQUIP_RING', 'EQUIP_DRESS'];

// UI_RelicIcon_15005_4 → '15005'
export const relicSetId = (icon) => (String(icon || '').match(/RelicIcon_(\d+)_\d/) || [])[1] || '';

const round1 = (x) => Math.round(x * 10) / 10;
const stat = (prop, val) => {
  const [l, pct] = GI_PROPS[prop] || [String(prop || '?').replace(/^FIGHT_PROP_/, '')];
  return { l, v: pct ? `${round1(val)}%` : String(Math.round(val)) };
};

// Оценка артефактов по крит-ценности (2×шанс + урон по допам): грубо, но
// стабильно; в «Развитии» её можно поправить руками.
export function critValue(gear) {
  return gear.reduce((s, g) => s + (g.cr || 0) * 2 + (g.cd || 0), 0);
}
export function giGearLevel(pieces, cv) {
  if (!pieces) return 0;
  if (pieces < 5 || cv < 60) return 1;
  if (cv < 120) return 2;
  if (cv < 180) return 3;
  return 4;
}

export function fromGenshin(avatarId, a, dict, catalog = []) {
  const info = dict.gi.chars[avatarId] || dict.gi.chars[String(a.avatarId)] || {};
  const fp = a.fightPropMap || {};
  const pct = (id) => round1((fp[id] || 0) * 100);
  const level = Number(a.propMap?.['4001']?.val) || 1;
  const cons = (a.talentIdList || []).length;
  const order = info.order || Object.keys(a.skillLevelMap || {}).map(Number);
  const talents = order.slice(0, 3).map((sid, i) => ({
    l: GAMES.genshin.talents[i],
    lv: a.skillLevelMap?.[sid] || 1,
    b: a.proudSkillExtraLevelMap?.[info.proud?.[sid]] || 0,
  }));

  const equip = a.equipList || [];
  const w = equip.find((e) => e.flat?.itemType === 'ITEM_WEAPON');
  const weapon = w ? {
    n: dict.gi.weapons[String(w.itemId)] || 'Оружие',
    icon: ui(w.flat.icon), r: w.flat.rankLevel || 0,
    lv: w.weapon?.level || 1, ref: (Object.values(w.weapon?.affixMap || {})[0] ?? 0) + 1,
    stats: (w.flat.weaponStats || []).map((s) => stat(s.appendPropId, s.statValue)),
  } : null;

  const relics = equip.filter((e) => e.flat?.itemType === 'ITEM_RELIQUARY')
    .sort((x, y) => GI_SLOTS.indexOf(x.flat.equipType) - GI_SLOTS.indexOf(y.flat.equipType));
  const crit = relics.map((e) => {
    const subs = e.flat.reliquarySubstats || [];
    const get = (id) => subs.find((s) => s.appendPropId === id)?.statValue || 0;
    return { cr: get('FIGHT_PROP_CRITICAL'), cd: get('FIGHT_PROP_CRITICAL_HURT') };
  });
  const cv = round1(critValue(crit));
  const gear = relics.map((e) => ({
    icon: ui(e.flat.icon), set: dict.gi.sets[relicSetId(e.flat.icon)] || '', r: e.flat.rankLevel || 0,
    lv: Math.max(0, (e.reliquary?.level || 1) - 1),
    main: stat(e.flat.reliquaryMainstat?.mainPropId, e.flat.reliquaryMainstat?.statValue || 0),
    subs: (e.flat.reliquarySubstats || []).map((s) => stat(s.appendPropId, s.statValue)),
  }));
  // Сеты: «2 шт.» и «4 шт.» — как в игре
  const setCount = {};
  gear.forEach((g) => { if (g.set) setCount[g.set] = (setCount[g.set] || 0) + 1; });
  const sets = Object.entries(setCount).filter(([, n]) => n >= 2).map(([n, k]) => ({ n, k: k >= 4 ? 4 : 2 }));

  const dmg = Math.max(...[30, ...Object.values(GI_DMG)].map((id) => fp[id] || 0));
  const elDmg = GI_DMG[info.el] ? fp[GI_DMG[info.el]] || 0 : 0;
  const stats = {
    hp: Math.round(fp[GI_FIGHT.hp] || 0), atk: Math.round(fp[GI_FIGHT.atk] || 0), def: Math.round(fp[GI_FIGHT.def] || 0),
    em: Math.round(fp[GI_FIGHT.em] || 0), er: pct(GI_FIGHT.er), cr: pct(GI_FIGHT.cr), cd: pct(GI_FIGHT.cd),
    dmg: round1(Math.max(dmg, elDmg) * 100),
  };

  const cat = catalog.find((c) => String(c.id) === String(avatarId)) || null;
  const art = info.costumes?.[a.costumeId] || info.art;
  return {
    key: String(avatarId),
    catalogId: cat ? cat.id : null,
    name: cat?.name || `Персонаж ${avatarId}`,
    plan: {
      level, cons, talents: talents.map((t) => t.lv), weapon: weapon ? `${weapon.n} R${weapon.ref}` : '',
      gear: giGearLevel(gear.length, cv), stats,
    },
    card: {
      game: 'genshin', el: info.el || cat?.el || '', r: cat?.r || 5,
      art: art ? ui(art) : '', icon: cat?.img || (info.side ? ui(info.side) : ''),
      level, cons, talents, weapon, gear, sets, cv,
      stats: [
        { l: 'HP', v: String(stats.hp) }, { l: 'Сила атаки', v: String(stats.atk) }, { l: 'Защита', v: String(stats.def) },
        { l: 'Мастерство стихий', v: String(stats.em) }, { l: 'Шанс крита', v: `${stats.cr}%` }, { l: 'Крит. урон', v: `${stats.cd}%` },
        { l: 'Восст. энергии', v: `${stats.er}%` }, { l: 'Бонус урона', v: `${stats.dmg}%` },
      ],
    },
  };
}

/* ---------------- Endfield ---------------- */

// Стихии Enka → как в каталоге приложения (ELEMENTS.endfield)
const EF_EL = { Cryst: 'Cryo', Fire: 'Heat', Natural: 'Nature', Pulse: 'Electric', Physical: 'Physical' };
const EF_SKILLS = ['NormalAttack', 'NormalSkill', 'ComboSkill', 'UltimateSkill']; // порядок GAMES.endfield.talents

export function efGearLevel(items) {
  if (!items.length) return 0;
  const avg = items.reduce((s, x) => s + (x.r || 0), 0) / items.length;
  if (avg < 4) return 1;
  if (items.length < 4 || avg < 5) return 2;
  return 3;
}

export function fromEndfield(avatarId, a, dict, catalog = []) {
  const tpl = String(a.templateId ?? avatarId);
  const info = dict.ef.chars[tpl] || {};
  const cat = catalog.find((c) => (info.en && norm(c.en) === norm(info.en)) || (info.ru && norm(c.name) === norm(info.ru))) || null;
  const levels = a.skillInfo?.levelInfo || [];
  const talents = EF_SKILLS.map((suffix, i) => {
    const s = levels.find((x) => String(x.skillId).endsWith('_' + suffix));
    return { l: GAMES.endfield.talents[i], lv: s?.skillLevel || 1, b: Math.max(0, (s?.skillEnhancedLevel || 0) - (s?.skillLevel || 0)) };
  });
  const wd = a.weapon ? dict.ef.weapons[String(a.weapon.templateId)] : null;
  const weapon = a.weapon ? {
    n: wd?.n || 'Оружие', icon: wd ? ui(wd.icon) : '', r: wd?.r || 0,
    lv: a.weapon.weaponLv || 1, ref: a.weapon.refineLv || 0, stats: [],
  } : null;
  const items = [...(a.equip || [])]
    .sort((x, y) => (x.key ?? 0) - (y.key ?? 0))
    .map((e) => dict.ef.items[String(e.value?.templateid)] || null)
    .filter(Boolean);
  const gear = items.map((it) => {
    const suit = dict.ef.suits[it.suit];
    return { icon: ui(it.icon), set: suit?.n || '', r: it.r || 0, lv: null, main: null, subs: [] };
  });
  const setCount = {};
  gear.forEach((g) => { if (g.set) setCount[g.set] = (setCount[g.set] || 0) + 1; });
  const sets = Object.entries(setCount).filter(([, n]) => n >= 3).map(([n, k]) => ({ n, k }));
  const level = a.level || 1;
  const cons = a.potentialLevel || 0;
  return {
    key: tpl,
    catalogId: cat ? cat.id : null,
    name: cat?.name || info.ru || info.en || `Оперативник ${tpl}`,
    plan: {
      level, cons, talents: talents.map((t) => t.lv),
      weapon: weapon ? `${weapon.n}${weapon.ref ? ` П${weapon.ref}` : ''}` : '',
      gear: efGearLevel(items), stats: null,
    },
    card: {
      game: 'endfield', el: cat?.el || EF_EL[info.el] || '', r: info.r || cat?.r || 5,
      art: cat?.img || '', icon: cat?.img || '',
      level, cons, talents, weapon, gear, sets, cv: null, stats: [],
    },
  };
}

/* ---------------- Honkai: Star Rail ---------------- */

// Итоговых статов Enka для HSR не отдаёт (их считает сайт) — берём уровень,
// эйдолоны, следы, конус и реликвии; в «Развитии» статы остаются ручными.
const HSR_PROPS = {
  HPDelta: ['HP'], HPAddedRatio: ['HP', 1], AttackDelta: ['Сила атаки'], AttackAddedRatio: ['Сила атаки', 1],
  DefenceDelta: ['Защита'], DefenceAddedRatio: ['Защита', 1], SpeedDelta: ['Скорость'], SpeedAddedRatio: ['Скорость', 1],
  CriticalChance: ['Шанс крита', 1], CriticalDamage: ['Крит. урон', 1],
  StatusProbability: ['Шанс эффекта', 1], StatusResistance: ['Сопр. эффектам', 1],
  BreakDamageAddedRatio: ['Эффект пробития', 1], HealRatio: ['Бонус исцеления', 1], SPRatio: ['Восст. энергии', 1],
  PhysicalAddedRatio: ['Физ. урон', 1], FireAddedRatio: ['Огн. урон', 1], IceAddedRatio: ['Лед. урон', 1],
  ThunderAddedRatio: ['Элек. урон', 1], WindAddedRatio: ['Ветр. урон', 1], QuantumAddedRatio: ['Квант. урон', 1],
  ImaginaryAddedRatio: ['Мним. урон', 1],
  BaseHP: ['HP'], BaseAttack: ['Сила атаки'], BaseDefence: ['Защита'],
};
const HSR_SLOTS = 6; // голова, руки, тело, ноги, сфера, канат
const hsrStat = (type, val) => {
  const [l, pct] = HSR_PROPS[String(type || '').replace(/Base$/, '')] || [String(type || '?')];
  if (pct) return { l, v: `${round1(val * 100)}%` };
  return { l, v: String(/^Speed/.test(type) ? round1(val) : Math.round(val)) };
};

// У HSR один ролл крита меньше, чем в Genshin (~5.8 КЦ против ~7.8) — пороги ниже.
export function hsrGearLevel(pieces, cv) {
  if (!pieces) return 0;
  if (pieces < HSR_SLOTS || cv < 45) return 1;
  if (cv < 90) return 2;
  if (cv < 135) return 3;
  return 4;
}

export function fromStarRail(avatarId, a, dict, catalog = []) {
  const id = String(a.avatarId ?? avatarId);
  const info = dict.hsr.chars[id] || {};
  const cat = catalog.find((c) => String(c.id) === id) || null;
  const level = a.level || 1;
  const cons = a.rank || 0;
  const tree = Object.fromEntries((a.skillTreeList || []).map((t) => [Number(t.pointId), t.level]));
  // бонус эйдолонов к навыкам: всё, что открыто до текущего эйдолона
  const bonus = [0, 0, 0, 0];
  for (let r = 1; r <= cons; r += 1) {
    for (const [slot, add] of Object.entries(info.bonus?.[r] || {})) bonus[slot] += add;
  }
  const talents = GAMES.hsr.talents.map((l, i) => ({ l, lv: tree[Number(id) * 1000 + i + 1] || 1, b: bonus[i] }));

  const eq = a.equipment;
  const wd = eq ? dict.hsr.weapons[String(eq.tid)] : null;
  const weapon = eq ? {
    n: wd?.n || 'Световой конус', icon: wd ? ui(wd.icon) : '', r: wd?.r || 0,
    lv: eq.level || 1, ref: eq.rank || 1,
    stats: (eq._flat?.props || []).map((p) => hsrStat(p.type, p.value)),
  } : null;

  const relics = [...(a.relicList || [])].sort((x, y) => (x.type || 0) - (y.type || 0));
  const gear = relics.map((r) => {
    const it = dict.hsr.items[String(r.tid)] || {};
    const [main, ...subs] = r._flat?.props || [];
    return {
      icon: it.icon ? ui(it.icon) : '', set: dict.hsr.sets[String(r._flat?.setID ?? it.set)] || '', r: it.r || 0,
      lv: r.level ?? null, main: main ? hsrStat(main.type, main.value) : null,
      subs: subs.map((p) => hsrStat(p.type, p.value)),
    };
  });
  const crit = relics.map((r) => {
    const subs = (r._flat?.props || []).slice(1);
    const get = (t) => (subs.find((p) => p.type === t)?.value || 0) * 100;
    return { cr: get('CriticalChance'), cd: get('CriticalDamage') };
  });
  const cv = round1(critValue(crit));
  // 4 реликвии (голова/руки/тело/ноги) дают сет 2/4, украшения (сфера/канат) — свой сет из 2
  const setCount = {};
  gear.forEach((g) => { if (g.set) setCount[g.set] = (setCount[g.set] || 0) + 1; });
  const sets = Object.entries(setCount).filter(([, n]) => n >= 2).map(([n, k]) => ({ n, k: k >= 4 ? 4 : 2 }));
  const art = info.skins?.[a.dressedSkinId] || info.art;

  return {
    key: id,
    catalogId: cat ? cat.id : null,
    name: cat?.name || info.n || `Персонаж ${id}`,
    plan: {
      level, cons, talents: talents.map((t) => t.lv),
      weapon: weapon ? `${weapon.n} S${weapon.ref}` : '',
      gear: hsrGearLevel(gear.length, cv), stats: null,
    },
    card: {
      game: 'hsr', el: info.el || cat?.el || '', r: info.r || cat?.r || 5,
      art: art ? ui(art) : '', icon: cat?.img || (info.side ? ui(info.side) : ''),
      level, cons, talents, weapon, gear, sets, cv, stats: [],
    },
  };
}

/* ---------------- Zenless Zone Zero ---------------- */

// Итоговых статов Enka для ZZZ тоже не отдаёт (их считает сайт по формулам) —
// берём уровень, майндскейп, навыки, амплификатор и диски; статы — вручную.
// Порядок навыков — как GAMES.zzz.talents; число — Index в SkillLevelList.
const ZZZ_SKILLS = [0, 2, 6, 1, 3];
const ZZZ_SLOTS = 6;
// Значения статов: проценты хранятся в сотых долях процента (2400 = 24%),
// восстановление энергии — в сотых (120 = 1.2).
export function zzzStat(dict, id, val) {
  const [l, kind] = dict.zzz.stats[String(id)] || [String(id || '?'), ''];
  if (kind === '%') return { l, v: `${round1(val / 100)}%` };
  if (kind === '.') return { l, v: String(round1(val / 100)) };
  return { l, v: String(Math.floor(val)) };
}
const zzzList = (x) => (Array.isArray(x) ? x : Object.entries(x || {}).map(([Index, Level]) => ({ Index: Number(Index), Level })));

// Порог оценки дисков: ролл крита 2.4% / крит. урона 4.8% (≈4.8 КЦ), дисков 6.
export function zzzGearLevel(pieces, cv) {
  if (!pieces) return 0;
  if (pieces < ZZZ_SLOTS || cv < 40) return 1;
  if (cv < 80) return 2;
  if (cv < 120) return 3;
  return 4;
}

export function fromZenless(avatarId, a, dict, catalog = []) {
  const id = String(a.Id ?? avatarId);
  const info = dict.zzz.chars[id] || {};
  const cat = catalog.find((c) => String(c.id) === id) || null;
  const level = a.Level || 1;
  const cons = a.TalentLevel || 0;
  const skills = Object.fromEntries(zzzList(a.SkillLevelList).map((x) => [Number(x.Index), x.Level]));
  // майндскейп 3 и 5 дают по +2 ко всем навыкам, кроме ядра
  const bonus = (cons >= 3 ? 2 : 0) + (cons >= 5 ? 2 : 0);
  const talents = ZZZ_SKILLS.map((idx, i) => ({ l: GAMES.zzz.talents[i], lv: skills[idx] || 1, b: bonus }));
  talents.push({ l: GAMES.zzz.talents[5], lv: (a.CoreSkillEnhancement || 0) + 1, b: 0 });

  const w = a.Weapon;
  const wd = w ? dict.zzz.weapons[String(w.Id)] : null;
  const weapon = w ? {
    n: wd?.n || 'Амплификатор', icon: wd ? ui(wd.icon) : '', r: wd?.r || 0,
    lv: w.Level || 1, ref: w.UpgradeLevel || 1,
    // приблизительные формулы из документации Enka
    stats: wd ? [
      zzzStat(dict, wd.main[0], wd.main[1] * (1 + 0.1568166666666667 * (w.Level || 0) + 0.8922 * (w.BreakLevel || 0))),
      zzzStat(dict, wd.sec[0], wd.sec[1] * (1 + 0.3 * (w.BreakLevel || 0))),
    ] : [],
  } : null;

  const discs = [...(a.EquippedList || [])].sort((x, y) => (x.Slot || 0) - (y.Slot || 0));
  const SCALE = { 5: 0.2, 4: 0.25, 3: 0.3 };
  const gear = discs.map((d) => {
    const e = d.Equipment || {};
    const it = dict.zzz.items[String(e.Id)] || {};
    const suit = dict.zzz.suits[it.suit] || {};
    const main = (e.MainPropertyList || [])[0];
    return {
      icon: suit.icon ? ui(suit.icon) : '', set: suit.n || '', r: it.r || 0, lv: e.Level ?? null,
      main: main ? zzzStat(dict, main.PropertyId, main.PropertyValue * (1 + (e.Level || 0) * (SCALE[it.r] || 0.2))) : null,
      // PropertyLevel — сколько раз выпал этот стат (1 + улучшения)
      subs: (e.RandomPropertyList || []).map((p) => zzzStat(dict, p.PropertyId, p.PropertyValue * (p.PropertyLevel || 1))),
    };
  });
  const crit = discs.map((d) => {
    const subs = d.Equipment?.RandomPropertyList || [];
    const get = (pid) => { const p = subs.find((x) => x.PropertyId === pid); return p ? (p.PropertyValue * (p.PropertyLevel || 1)) / 100 : 0; };
    return { cr: get(20103), cd: get(21103) };
  });
  const cv = round1(critValue(crit));
  const setCount = {};
  gear.forEach((g) => { if (g.set) setCount[g.set] = (setCount[g.set] || 0) + 1; });
  const sets = Object.entries(setCount).filter(([, n]) => n >= 2).map(([n, k]) => ({ n, k: k >= 4 ? 4 : 2 }));
  const art = info.skins?.[a.SkinId] || info.art;

  return {
    key: id,
    catalogId: cat ? cat.id : null,
    name: cat?.name || info.n || `Агент ${id}`,
    plan: {
      level, cons, talents: talents.map((t) => t.lv),
      weapon: weapon ? `${weapon.n} Ф${weapon.ref}` : '',
      gear: zzzGearLevel(gear.length, cv), stats: null,
    },
    card: {
      game: 'zzz', el: cat?.el || info.el || '', r: info.r || cat?.r || 5,
      art: art ? ui(art) : '', icon: cat?.img || (info.side ? ui(info.side) : ''),
      level, cons, talents, weapon, gear, sets, cv, stats: [],
    },
  };
}

export function parseBuild(game, avatarId, data, dict, catalog) {
  if (game === 'genshin') return fromGenshin(avatarId, data, dict, catalog);
  if (game === 'hsr') return fromStarRail(avatarId, data, dict, catalog);
  if (game === 'zzz') return fromZenless(avatarId, data, dict, catalog);
  return fromEndfield(avatarId, data, dict, catalog);
}

/* ---------------- Запись в «Развитие» ---------------- */

// Обновляем только «сейчас»: уровень, таланты, созвездия, оружие, статы и
// оценку артефактов. Цели, материалы, заметки и отряды не трогаем.
// parsed: [{ key, catalogId, name, plan, card, build: { id, name, live }, hash }]
export function mergeBuilds(game, roster, parsed, now = Date.now()) {
  const chars = [...(roster.chars || [])];
  const owned = { ...(roster.owned || {}) };
  const result = { added: [], updated: [] };
  for (const p of parsed) {
    let i = chars.findIndex((c) => c.enka?.key === p.key);
    if (i < 0) i = chars.findIndex((c) => !c.enka && norm(c.name) === norm(p.name));
    const base = i >= 0 ? chars[i] : emptyChar(game, p.name);
    const next = {
      ...base,
      level: p.plan.level,
      cons: p.plan.cons,
      talents: p.plan.talents,
      weapon: p.plan.weapon || base.weapon || '',
      gear: p.plan.gear,
      stats: p.plan.stats ? { ...(base.stats || {}), ...p.plan.stats } : (base.stats || {}),
      enka: { key: p.key, hash: p.hash, build: p.build, at: now, ...p.card },
    };
    if (i >= 0) { chars[i] = next; result.updated.push(p.name); } else { chars.push(next); result.added.push(p.name); }
    if (p.catalogId != null) owned[p.catalogId] = { ...(owned[p.catalogId] || {}), cons: p.plan.cons };
  }
  return { chars, owned, ...result };
}
