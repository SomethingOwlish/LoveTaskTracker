#!/usr/bin/env node
// Обновить каталог персонажей из открытых баз:
//  • Genshin и HSR — Project Amber (gi.yatta.moe / sr.yatta.moe): русские имена,
//    звёздность, стихия, оружие/путь, короткое описание и картинка;
//  • ZZZ — справочник Enka.Network (официальные русские имена, ранг, стихия,
//    специализация, иконка); id совпадают с Enka, поэтому билды находят героя;
//  • Arknights (старый) — игровые данные глобальной версии (ArknightsAssets/ArknightsGamedata), все 1–6★.
//    Официального русского перевода у игры нет — имена английские.
// Запуск: `node scripts/gacha-catalog.mjs` (все) или `node scripts/gacha-catalog.mjs zzz arknights`.
// Пишет src/gacha/{genshin,hsr,zzz,arknights}.json.
// Endfield в этих базах нет — его каталог (src/gacha/endfield.json) правится руками.
// Анонсированных, которых в базах ещё нет, вписывай в src/gacha/upcoming.json:
// когда персонаж появится в базе, анонс скроется сам (сверка по имени).
// Советы по отрядам живут отдельно, в src/gacha/guides.js, и скрипт их не трогает.
import { writeFile } from 'node:fs/promises';

const OUT = new URL('../src/gacha/', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 3) {
  for (let i = 0; ; i += 1) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'gacha-catalog-script' } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return (await r.json()).data;
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1000 * (i + 1));
    }
  }
}

// «\n», {NICKNAME}, {F#а}{M#} и прочая разметка игры → обычный текст
function clean(s) {
  return String(s || '')
    .replace(/\\n|\n/g, ' ')
    .replace(/\{NICKNAME\}/g, 'Первопроходец')
    .replace(/\{F#([^}]*)\}\{M#([^}]*)\}/g, '$2')
    .replace(/\{M#([^}]*)\}\{F#([^}]*)\}/g, '$1')
    .replace(/\{[FM]#[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function genshin() {
  const [ru, en] = await Promise.all([get('https://gi.yatta.moe/api/v2/ru/avatar'), get('https://gi.yatta.moe/api/v2/en/avatar')]);
  const out = [];
  let traveler = false;
  for (const [id, x] of Object.entries(ru.items)) {
    const isTraveler = id.startsWith('10000005') || id.startsWith('10000007');
    if (isTraveler) {
      if (traveler) continue;
      traveler = true;
    }
    let d = '';
    try {
      const full = await get(`https://gi.yatta.moe/api/v2/ru/avatar/${id}`);
      d = clean(full.fetter?.detail);
      await sleep(120);
    } catch (e) { console.warn('нет описания', id, e.message); }
    out.push({
      id: isTraveler ? 'traveler' : id,
      name: isTraveler ? 'Путешественник' : clean(x.name),
      en: isTraveler ? 'Traveler' : clean(en.items[id]?.name || x.name),
      r: x.rank === 105 ? 5 : x.rank, // 105 — «особые» 5★ (Алой)
      el: isTraveler ? 'Any' : x.element || null,
      w: x.weaponType?.replace('WEAPON_', '') || null,
      region: x.region || null,
      img: `https://gi.yatta.moe/assets/UI/${x.icon}.png`,
      d,
      rel: x.release || 0,
    });
  }
  return out.sort((a, b) => b.rel - a.rel);
}

async function hsr() {
  const [ru, en] = await Promise.all([get('https://sr.yatta.moe/api/v2/ru/avatar'), get('https://sr.yatta.moe/api/v2/en/avatar')]);
  const out = [];
  const paths = new Set();
  for (const [id, x] of Object.entries(ru.items)) {
    const path = x.types?.pathType;
    const isTb = id.startsWith('80');
    // Первопроходец: по одной карточке на путь (мальчик/девочка — одно и то же)
    if (isTb) {
      if (paths.has(path)) continue;
      paths.add(path);
    }
    let d = '';
    let pathRu = null;
    try {
      const full = await get(`https://sr.yatta.moe/api/v2/ru/avatar/${id}`);
      d = clean(full.fetter?.description);
      pathRu = full.types?.pathType?.name || null;
      await sleep(120);
    } catch (e) { console.warn('нет описания', id, e.message); }
    out.push({
      id: isTb ? `tb-${path}` : id,
      name: isTb ? `Первопроходец${pathRu ? ` · ${pathRu}` : ''}` : clean(x.name),
      en: isTb ? `Trailblazer (${path})` : clean(en.items[id]?.name || x.name),
      pathRu,
      r: x.rank,
      el: x.types?.combatType || null,
      w: path || null,
      img: `https://raw.githubusercontent.com/Mar-7th/StarRailRes/master/icon/character/${id}.png`,
      d: isTb ? 'Главный герой: путешествует на Звёздном экспрессе и носит в себе Стелларон. Путь меняется по сюжету.' : d,
      rel: x.release || 0,
    });
  }
  // Одинаковые имена (Март 7 Сохранения и Охоты) — различаем по пути
  const seen = {};
  out.forEach((c) => { seen[c.name] = (seen[c.name] || 0) + 1; });
  out.forEach((c) => { if (seen[c.name] > 1 && !c.id.startsWith('tb-') && c.pathRu) { c.name += ` · ${c.pathRu}`; c.en += ` (${c.w})`; } });
  out.forEach((c) => { delete c.pathRu; });
  return out.sort((a, b) => b.rel - a.rel);
}

// Enka: основная стихия — последняя «обычная» (у Мияби FireFrost + Ice → Ice)
const ZZZ_BASE_EL = ['Physics', 'Fire', 'Ice', 'Elec', 'Ether', 'Wind', 'Lumen'];
async function zzz() {
  const raw = async (path) => {
    const r = await fetch(`https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz/${path}`, { headers: { 'user-agent': 'gacha-catalog-script' } });
    if (!r.ok) throw new Error(`${r.status} ${path}`);
    return r.json();
  };
  const [avatars, locs] = await Promise.all([raw('avatars.json'), raw('locs.json')]);
  const out = [];
  for (const [id, a] of Object.entries(avatars)) {
    const els = a.ElementTypes || [];
    out.push({
      id,
      name: locs.ru?.[a.Name] || locs.en?.[a.Name] || id,
      en: locs.en?.[a.Name] || '',
      r: Number(a.Rarity) + 1, // 4 = S → 5, 3 = A → 4
      el: [...els].reverse().find((e) => ZZZ_BASE_EL.includes(e)) || els[0] || null,
      w: a.ProfessionType || null,
      img: a.CircleIcon ? `https://enka.network${a.CircleIcon}` : '',
      d: '',
    });
  }
  // новые агенты — с бо́льшими номерами
  return out.sort((x, y) => Number(y.id) - Number(x.id));
}

async function arknights() {
  // ArknightsAssets/ArknightsGamedata обновляется с каждым патчем глобалки (YoStar-дамп отстаёт)
  const r = await fetch('https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/master/en/gamedata/excel/character_table.json', { headers: { 'user-agent': 'gacha-catalog-script' } });
  if (!r.ok) throw new Error(`${r.status} character_table`);
  const table = await r.json();
  const PROF = ['PIONEER', 'WARRIOR', 'TANK', 'SNIPER', 'CASTER', 'MEDIC', 'SUPPORT', 'SPECIAL'];
  const out = [];
  for (const [id, c] of Object.entries(table)) {
    if (!id.startsWith('char_') || c.isNotObtainable || !PROF.includes(c.profession)) continue;
    const rar = Number(String(c.rarity).replace('TIER_', ''));
    out.push({
      id, name: c.name, en: c.name, r: rar, el: c.profession, w: c.position || null,
      img: `https://raw.githubusercontent.com/yuanyan3060/ArknightsGameResource/main/avatar/${id}.png`, d: '',
    });
  }
  // номер в id растёт с выходом героя (char_1035_… новее char_002_…)
  const num = (x) => Number((x.id.match(/^char_(\d+)/) || [])[1] || 0);
  return out.sort((a, b) => b.r - a.r || num(b) - num(a));
}

const ALL = { genshin, hsr, zzz, arknights };
const only = process.argv.slice(2).filter((x) => ALL[x]);
for (const [name, fn] of Object.entries(ALL).filter(([k]) => !only.length || only.includes(k))) {
  const list = await fn();
  await writeFile(new URL(`${name}.json`, OUT), JSON.stringify(list, null, 0).replace(/\},\{/g, '},\n{') + '\n');
  console.log(`${name}: ${list.length} персонажей`);
}
