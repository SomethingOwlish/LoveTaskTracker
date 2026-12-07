// Каталог персонажей: что есть в игре (src/gacha/*.json, обновляется скриптом
// scripts/gacha-catalog.mjs или руками) + свои персонажи игрока из Firestore.
// Отметки «есть у меня» хранятся в gachaRoster: owned = { id: { cons, note } }.
import { GAMES } from './gacha.js';
import { guideFor } from '../gacha/guides.js';
import upcoming from '../gacha/upcoming.json';

const loaders = {
  genshin: () => import('../gacha/genshin.json'),
  hsr: () => import('../gacha/hsr.json'),
  zzz: () => import('../gacha/zzz.json'),
  endfield: () => import('../gacha/endfield.json'),
  arknights: () => import('../gacha/arknights.json'),
};
const cache = {};
export function loadCatalog(game) {
  if (!cache[game]) cache[game] = loaders[game]().then((m) => withUpcoming(m.default || m, upcoming[game] || []));
  return cache[game];
}

// Анонсированные (src/gacha/upcoming.json, правится руками) — в начало списка,
// пока их нет в базе. Как только скрипт подтянет персонажа, анонс скрывается сам.
export function withUpcoming(base, soon = []) {
  const norm = (s) => String(s || '').toLowerCase().trim();
  const have = new Set(base.flatMap((c) => [norm(c.en), norm(c.name)]));
  return [...soon.filter((c) => !have.has(norm(c.en)) && !have.has(norm(c.name))), ...base];
}

// Подсказки имён при вводе круток: сначала нужной редкости, по совпадению
// с началом имени (рус. или англ.), потом по вхождению; при равенстве — новые выше.
export function nameHints(catalog, q, { r, top, limit = 6 } = {}) {
  const s = String(q || '').toLowerCase().trim();
  const pool = (catalog || []).filter((c) => c.r >= top - 1);
  const score = (c) => {
    const names = [c.name, c.en].map((x) => String(x || '').toLowerCase());
    let m = 0;
    if (s) {
      if (names.some((x) => x === s)) return -1; // уже вписано
      if (names.some((x) => x.startsWith(s) || x.split(/[\s-]/).some((w) => w.startsWith(s)))) m = 2;
      else if (names.some((x) => x.includes(s))) m = 1;
      else return -1;
    }
    return m * 2 + (r && c.r === Number(r) ? 1 : 0);
  };
  // свежие выше: анонсы, потом по дате выхода, без даты — что дописано позже
  const fresh = (x) => (x.c.soon ? 3e9 : x.c.rel || 0) * 1e4 + x.i;
  return pool.map((c, i) => ({ c, sc: score(c), i }))
    .filter((x) => x.sc >= 0)
    .sort((a, b) => b.sc - a.sc || fresh(b) - fresh(a))
    .slice(0, limit)
    .map((x) => x.c);
}

// Стихии: подпись и цвет кружка
export const ELEMENTS = {
  genshin: {
    Fire: ['Пиро', '#ef7a35'], Water: ['Гидро', '#4cc2f1'], Wind: ['Анемо', '#74c2a8'], Electric: ['Электро', '#af8ec1'],
    Grass: ['Дендро', '#a5c83b'], Ice: ['Крио', '#9fd6e3'], Rock: ['Гео', '#fab632'], Any: ['Любая', '#999'],
  },
  hsr: {
    Physical: ['Физический', '#c7c7c7'], Fire: ['Огненный', '#e62929'], Ice: ['Ледяной', '#47c7fd'], Thunder: ['Электрический', '#d376f0'],
    Wind: ['Ветряной', '#00ff9c'], Quantum: ['Квантовый', '#6f60e0'], Imaginary: ['Мнимый', '#f4d258'],
  },
  zzz: {
    Physics: ['Физический', '#e0c35a'], Fire: ['Огненный', '#ef5a35'], Ice: ['Ледяной', '#7fd3f0'], Elec: ['Электрический', '#3fa2f0'],
    Ether: ['Эфирный', '#e55fb7'], Wind: ['Ветровой', '#5fd6a2'], Lumen: ['Люмен', '#f4e27a'],
  },
  endfield: {
    Physical: ['Физический', '#c7c7c7'], Heat: ['Жар', '#ef7a35'], Cryo: ['Крио', '#7fd3f0'], Electric: ['Электро', '#e0c93c'], Nature: ['Природа', '#8cc63f'],
  },
  // У Arknights стихий нет — вместо них классы
  arknights: {
    PIONEER: ['Авангард', '#5c8fd6'], WARRIOR: ['Страж', '#d65c5c'], TANK: ['Защитник', '#c9a347'], SNIPER: ['Снайпер', '#7cc26a'],
    CASTER: ['Кастер', '#a974d6'], MEDIC: ['Медик', '#5fd6c4'], SUPPORT: ['Поддержка', '#d68ac2'], SPECIAL: ['Специалист', '#8a8a8a'],
  },
};

export const WEAPONS = {
  SWORD_ONE_HAND: 'Одноручный меч', CLAYMORE: 'Двуручный меч', POLE: 'Древковое', BOW: 'Лук', CATALYST: 'Катализатор',
  Warrior: 'Разрушение', Rogue: 'Охота', Mage: 'Эрудиция', Shaman: 'Гармония', Warlock: 'Небытие', Knight: 'Сохранение',
  Priest: 'Изобилие', Memory: 'Память', Elation: 'Радость',
  // ZZZ: специализация агента
  Attack: 'Атака', Stun: 'Оглушение', Anomaly: 'Аномалия', Support: 'Поддержка', Defense: 'Защита', Rupture: 'Прорыв', Armorer: 'Оружейник',
  // Arknights: где стоит
  MELEE: 'Ближний бой', RANGED: 'Дальний бой',
};

export const elementOf = (game, el) => ELEMENTS[game]?.[el] || (el ? [el, '#999'] : null);

// Каталог + свои персонажи, с отметками владения и подсказками.
export function mergeCatalog(game, base = [], custom = [], owned = {}) {
  const ids = new Set(base.map((c) => c.id));
  const all = [...base, ...custom.filter((c) => !ids.has(c.id)).map((c) => ({ ...c, custom: true }))];
  return all.map((c) => ({ ...c, own: owned[c.id] || null, guide: guideFor(game, c.en || c.name) }));
}

// Фильтр и сортировка списка
export function filterCatalog(list, { q = '', rarity = 'all', el = 'all', show = 'all' } = {}) {
  const s = q.trim().toLowerCase();
  return list.filter((c) => (
    (!s || c.name.toLowerCase().includes(s) || String(c.en || '').toLowerCase().includes(s))
    && (rarity === 'all' || String(c.r) === String(rarity))
    && (el === 'all' || c.el === el)
    && (show === 'all' || (show === 'own' ? !!c.own : !c.own))
  ));
}

// Ссылка на поиск гайда (у сайтов-гайдов нет стабильных адресов для всех героев)
export function guideLink(game, c) {
  // у Prydwen адреса Endfield совпадают с нашими id
  if (game === 'endfield' && !c.custom) return `https://www.prydwen.gg/arknights-endfield/characters/${c.id}`;
  // у Prydwen адреса ZZZ — английское имя через дефис
  if (game === 'zzz' && !c.custom && c.en) return `https://www.prydwen.gg/zenless/characters/${c.en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  const q = `${c.en || c.name} ${GAMES[game].name} build team guide`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
}

// Выпал персонаж из каталога — отмечаем «есть» или +1 к созвездию/эйдолону.
// Сопоставляем по русскому или английскому имени без регистра.
export function applyDrops(game, owned, catalog, drops) {
  const next = { ...owned };
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const changed = [];
  for (const d of drops) {
    if (d.k === 'w') continue;
    const c = catalog.find((x) => norm(x.name) === norm(d.n) || norm(x.en) === norm(d.n));
    if (!c) continue;
    const cur = next[c.id];
    if (!cur) { next[c.id] = { cons: 0 }; changed.push({ name: c.name, cons: 0, isNew: true }); }
    else {
      const cons = Math.min(GAMES[game].consMax, (cur.cons || 0) + 1);
      next[c.id] = { ...cur, cons };
      changed.push({ name: c.name, cons, isNew: false });
    }
  }
  return { owned: next, changed };
}

// «Отметить списком»: имена через строку или запятую (рус. или англ., регистр и
// знаки не важны) → кого отметить «есть». Уже отмеченных не трогаем.
export function markByNames(catalog, owned, text) {
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, '');
  const by = new Map();
  for (const c of catalog || []) for (const n of [c.name, c.en]) if (n && !by.has(norm(n))) by.set(norm(n), c);
  const names = String(text || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
  const next = { ...owned };
  const added = [], already = [], missing = [];
  const seen = new Set();
  for (const n of names) {
    const c = by.get(norm(n));
    if (!c) { missing.push(n); continue; }
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    if (next[c.id]) already.push(c.name);
    else { next[c.id] = { cons: 0 }; added.push(c.name); }
  }
  return { owned: next, added, already, missing };
}

export function customChar({ name, r, el, img, d }) {
  return {
    id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: name.trim(), en: '', r: Number(r) || 5, el: el || null, img: (img || '').trim(), d: (d || '').trim(),
  };
}
