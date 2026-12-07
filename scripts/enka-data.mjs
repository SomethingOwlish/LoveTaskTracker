#!/usr/bin/env node
// Словарь для импорта билдов из Enka.Network: русские названия оружия,
// сетов артефактов и снаряжения, иконки и порядок талантов.
// Берётся из открытого репозитория Enka (github.com/EnkaNetwork/API-docs/store)
// и сжимается до того, что нужно приложению. Запуск: `node scripts/enka-data.mjs`.
// Пишет src/gacha/enka.json (Genshin, Endfield, HSR, ZZZ). Перезапускай после патчей: иначе новое оружие и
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

async function starRail() {
  // honker_* в репозитории устарели — берём avatars/weapons/relics/ranks
  const [avatars, weapons, relics, ranks, hsr] = await Promise.all([
    get('hsr/avatars.json'), get('hsr/weapons.json'), get('hsr/relics.json'), get('hsr/ranks.json'), get('hsr/hsr.json'),
  ]);
  const ru = (hash) => hsr.ru?.[String(hash)] || hsr.en?.[String(hash)] || '';
  const chars = {};
  for (const [id, a] of Object.entries(avatars)) {
    // Эйдолоны дают +уровни навыкам: { номер эйдолона: { 0..3 (база/навык/ульта/талант): +N } }
    const bonus = {};
    (a.RankIDList || []).forEach((rid, i) => {
      for (const [point, add] of Object.entries(ranks[rid]?.SkillAddLevelList || {})) {
        const slot = Number(point) % 1000 - 1; // …001 базовая, …002 навык, …003 ульта, …004 талант
        if (String(point).startsWith(id) && slot >= 0 && slot <= 3) (bonus[i + 1] = bonus[i + 1] || {})[slot] = add;
      }
    });
    const skins = {};
    for (const [sid, s] of Object.entries(a.Skins || {})) if (s.AvatarCutinFrontImgPath) skins[sid] = file(s.AvatarCutinFrontImgPath);
    chars[id] = {
      n: ru(a.AvatarName?.Hash), el: a.Element, r: a.Rarity,
      art: file(a.AvatarCutinFrontImgPath), side: file(a.AvatarSideIconPath),
      ...(Object.keys(bonus).length ? { bonus } : {}),
      ...(Object.keys(skins).length ? { skins } : {}),
    };
  }
  const weps = {};
  for (const [id, w] of Object.entries(weapons)) {
    // большая картинка конуса весит мегабайты — берём иконку из LightConeIcons
    weps[id] = { n: ru(w.EquipmentName?.Hash), r: w.Rarity, icon: `hsr/SpriteOutput/ItemIcon/LightConeIcons/${id}` };
  }
  const items = {};
  for (const [id, it] of Object.entries(relics.Items)) items[id] = { icon: file(it.Icon), set: String(it.SetID), r: it.Rarity };
  const sets = {};
  for (const [id, s] of Object.entries(relics.Sets)) { const n = ru(s.Name); if (n) sets[id] = n; }
  return { chars, weapons: weps, items, sets };
}

async function zenless() {
  const [avatars, weapons, equips, props, locs] = await Promise.all([
    get('zzz/avatars.json'), get('zzz/weapons.json'), get('zzz/equipments.json'), get('zzz/property.json'), get('zzz/locs.json'),
  ]);
  const loc = (key) => locs.ru?.[key] || locs.en?.[key] || '';
  const chars = {};
  for (const [id, a] of Object.entries(avatars)) {
    const skins = {};
    for (const [sid, sk] of Object.entries(a.Skins || {})) if (sk.Image) skins[sid] = file(sk.Image);
    chars[id] = {
      n: loc(a.Name), r: Number(a.Rarity) + 1, el: a.ElementTypes?.[a.ElementTypes.length - 1] || '',
      art: file(a.Image), side: file(a.CircleIcon),
      ...(Object.keys(skins).length ? { skins } : {}),
    };
  }
  const weps = {};
  for (const [id, w] of Object.entries(weapons)) {
    weps[id] = {
      n: loc(w.ItemName), r: Number(w.Rarity) + 1, icon: file(w.ImagePath),
      main: [w.MainStat?.PropertyId, w.MainStat?.PropertyValue], sec: [w.SecondaryStat?.PropertyId, w.SecondaryStat?.PropertyValue],
    };
  }
  const items = {};
  for (const [id, it] of Object.entries(equips.Items)) items[id] = { suit: String(it.SuitId), r: Number(it.Rarity) + 1 };
  const suits = {};
  for (const [id, x] of Object.entries(equips.Suits)) suits[id] = { n: loc(x.Name), icon: file(x.Icon) };
  // Названия статов: { id: [название, '%' | '' | '.' (сотые доли)] }
  const stats = {};
  for (const [id, p] of Object.entries(props)) {
    if (id.length !== 5 || !p.Name) continue;
    const base = p.Name.replace(/_(base|Base)$/, '');
    const label = loc(p.Name) || loc(base) || p.Name;
    const short = label.replace(/^Базов(ая|ое|ые|ый) /, '').replace(/^./, (c) => c.toUpperCase())
      .replace(/^Процент HP$/, 'HP').replace(/^Процент атаки$/, 'Сила атаки').replace(/^Процент защиты$/, 'Защита')
      .replace(/^Процент пробивания$/, 'Пробивание').replace(/^Шанс крит\. попадания$/, 'Шанс крита');
    stats[id] = [short, p.Format.includes('%') ? '%' : p.Format.includes('##') ? '.' : ''];
  }
  return { chars, weapons: weps, items, suits, stats };
}

const data = { gi: await genshin(), ef: await endfield(), hsr: await starRail(), zzz: await zenless() };
await writeFile(OUT, JSON.stringify(data));
console.log(`enka.json: GI ${Object.keys(data.gi.chars).length} персонажей, ${Object.keys(data.gi.weapons).length} оружий, ${Object.keys(data.gi.sets).length} сетов; `
  + `EF ${Object.keys(data.ef.chars).length} персонажей, ${Object.keys(data.ef.weapons).length} оружий, ${Object.keys(data.ef.items).length} предметов; `
  + `HSR ${Object.keys(data.hsr.chars).length} персонажей, ${Object.keys(data.hsr.weapons).length} конусов, ${Object.keys(data.hsr.sets).length} сетов; `
  + `ZZZ ${Object.keys(data.zzz.chars).length} агентов, ${Object.keys(data.zzz.weapons).length} амплификаторов, ${Object.keys(data.zzz.suits).length} сетов дисков`);
