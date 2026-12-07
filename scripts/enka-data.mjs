#!/usr/bin/env node
// Словарь для импорта билдов из Enka.Network: русские названия оружия,
// сетов артефактов и снаряжения, иконки и порядок талантов.
// Берётся из открытого репозитория Enka (github.com/EnkaNetwork/API-docs/store)
// и сжимается до того, что нужно приложению. Запуск: `node scripts/enka-data.mjs`.
// Пишет src/gacha/enka.json. Перезапускай после патчей: иначе новое оружие и
// сеты покажутся без названия (по номеру).
import { writeFile } from 'node:fs/promises';

const OUT = new URL('../src/gacha/enka.json', import.meta.url);
const BASE = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store';

async function get(path) {
  const r = await fetch(`${BASE}/${path}`, { headers: { 'user-agent': 'love-task-tracker-enka-script' } });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

const name = (locs, hash) => locs.ru?.[String(hash)] || locs.en?.[String(hash)] || '';
const file = (p) => String(p || '').replace(/^\/ui\//, '').replace(/\.png$/, '');

async function genshin() {
  const [avatars, weapons, relics, locs] = await Promise.all([
    get('gi/avatars.json'), get('gi/weapons.json'), get('gi/relics.json'), get('gi/locs.json'),
  ]);
  const chars = {};
  for (const [id, a] of Object.entries(avatars)) {
    const side = file(a.SideIconName);
    const costumes = {};
    for (const [cid, c] of Object.entries(a.Costumes || {})) if (c.Art) costumes[cid] = file(c.Art);
    chars[id] = {
      el: a.Element,
      // UI_AvatarIcon_Side_Kazuha → UI_Gacha_AvatarImg_Kazuha (большой сплэш)
      art: side.replace('UI_AvatarIcon_Side_', 'UI_Gacha_AvatarImg_'),
      side,
      order: a.SkillOrder,
      proud: a.ProudMap,
      ...(Object.keys(costumes).length ? { costumes } : {}),
    };
  }
  // Хэши названий в старых билдах не совпадают со справочником, поэтому
  // оружие ищем по itemId, а сет артефакта — по номеру из иконки
  // (UI_RelicIcon_15005_4 → сет 15005).
  const weps = {};
  for (const [id, w] of Object.entries(weapons)) { const n = name(locs, w.NameTextMapHash); if (n) weps[id] = n; }
  const sets = {};
  for (const [id, s] of Object.entries(relics.Sets)) { const n = name(locs, s.Name); if (n) sets[id] = n; }
  return { chars, weapons: weps, sets };
}

async function endfield() {
  const [avatars, weapons, equips, locs] = await Promise.all([
    get('ef/avatars.json'), get('ef/weapons.json'), get('ef/equips.json'), get('ef/locs.json'),
  ]);
  const chars = {};
  for (const [id, a] of Object.entries(avatars)) {
    chars[id] = {
      str: a.StrId, ru: name(locs, a.NameHash), en: locs.en?.[a.NameHash] || '',
      r: a.Rarity, el: a.Element, wt: a.WeaponType,
    };
  }
  const weps = {};
  for (const [id, w] of Object.entries(weapons)) {
    // в справочнике путь без папки, а лежит иконка в itemicon/
    weps[id] = { n: name(locs, w.NameHash), r: w.Rarity, icon: 'ef/itemicon/' + file(w.Icon).replace(/^ef\//, '') };
  }
  const items = {};
  for (const [id, it] of Object.entries(equips.Items)) items[id] = { icon: file(it.Icon), suit: it.SuitId || '', r: it.Rarity };
  const suits = {};
  for (const [id, s] of Object.entries(equips.Suits)) suits[id] = { n: name(locs, s.NameHash), icon: file(s.Icon) };
  return { chars, weapons: weps, items, suits };
}

const data = { gi: await genshin(), ef: await endfield() };
await writeFile(OUT, JSON.stringify(data));
console.log(`enka.json: GI ${Object.keys(data.gi.chars).length} персонажей, ${Object.keys(data.gi.weapons).length} оружий, ${Object.keys(data.gi.sets).length} сетов; `
  + `EF ${Object.keys(data.ef.chars).length} персонажей, ${Object.keys(data.ef.weapons).length} оружий, ${Object.keys(data.ef.items).length} предметов`);
