import { describe, it, expect } from 'vitest';
import {
  listBuilds, fromGenshin, fromEndfield, fromStarRail, hsrGearLevel, mergeBuilds, relicSetId, giGearLevel, efGearLevel, gameOfHoyo, ui,
} from '../src/lib/enka.js';

const dict = {
  gi: {
    chars: { 10000047: { el: 'Wind', art: 'UI_Gacha_AvatarImg_Kazuha', side: 'UI_AvatarIcon_Side_Kazuha', order: [10471, 10472, 10475], proud: { 10471: 4731, 10472: 4732, 10475: 4739 } } },
    weapons: { 11509: 'Клятва свободы' },
    sets: { 15005: 'Изумрудная тень' },
  },
  ef: {
    chars: { 44: { str: 'chr_0025_ardelia', ru: 'Арделия', en: 'Ardelia', r: 6, el: 'Natural', wt: 'Wand' } },
    weapons: { 3269: { n: 'Мечта о звездном береге', r: 6, icon: 'ef/itemicon/wpn_funnel_0013' } },
    items: {
      1: { icon: 'ef/itemicon/a', suit: 'suit_x', r: 5 }, 2: { icon: 'ef/itemicon/b', suit: 'suit_x', r: 5 },
      3: { icon: 'ef/itemicon/c', suit: 'suit_x', r: 5 }, 4: { icon: 'ef/itemicon/d', suit: '', r: 5 },
    },
    suits: { suit_x: { n: 'Вечный ксиранит', icon: 'ef/x' } },
  },
  hsr: {
    chars: { 1501: { n: 'Искра', el: 'Fire', r: 5, art: 'hsr/SpriteOutput/AvatarDrawCard/1501', side: 'hsr/side', bonus: { 3: { 0: 1, 1: 2 }, 5: { 2: 2, 3: 2 } }, skins: { 1150101: 'hsr/skin' } } },
    weapons: { 23053: { n: 'Зачарованные царством огоньков', r: 5, icon: 'hsr/SpriteOutput/ItemIcon/LightConeIcons/23053' } },
    items: { 61291: { icon: 'hsr/r1', set: '129', r: 5 }, 61292: { icon: 'hsr/r2', set: '129', r: 5 } },
    sets: { 129: 'Блистательная чародейка' },
  },
};

const relic = (slot, cr, cd) => ({
  itemId: 1, reliquary: { level: 21 },
  flat: {
    itemType: 'ITEM_RELIQUARY', equipType: slot, icon: 'UI_RelicIcon_15005_4', rankLevel: 5,
    reliquaryMainstat: { mainPropId: 'FIGHT_PROP_HP', statValue: 4780 },
    reliquarySubstats: [{ appendPropId: 'FIGHT_PROP_CRITICAL', statValue: cr }, { appendPropId: 'FIGHT_PROP_CRITICAL_HURT', statValue: cd }],
  },
});
const kazuha = {
  avatarId: 10000047,
  propMap: { 4001: { val: '90' } },
  talentIdList: [1, 2],
  skillLevelMap: { 10471: 10, 10472: 9, 10475: 8 },
  proudSkillExtraLevelMap: { 4732: 3 },
  fightPropMap: { 2000: 20414, 2001: 1151.4, 2002: 958, 28: 737.2, 23: 1.447, 20: 0.334, 22: 0.757, 44: 0.616 },
  equipList: [
    { itemId: 11509, weapon: { level: 90, affixMap: { 111509: 0 } }, flat: { itemType: 'ITEM_WEAPON', icon: 'UI_EquipIcon_Sword_Widsith', rankLevel: 5, weaponStats: [{ appendPropId: 'FIGHT_PROP_BASE_ATTACK', statValue: 608 }, { appendPropId: 'FIGHT_PROP_ELEMENT_MASTERY', statValue: 198 }] } },
    relic('EQUIP_DRESS', 3.9, 7.8), relic('EQUIP_BRACER', 3.9, 7.8), relic('EQUIP_NECKLACE', 3.9, 7.8), relic('EQUIP_SHOES', 3.9, 7.8), relic('EQUIP_RING', 3.9, 7.8),
  ],
};
const ardelia = {
  templateId: 44, level: 90, potentialLevel: 2,
  skillInfo: { levelInfo: [
    { skillId: 'chr_0025_ardelia_ComboSkill', skillLevel: 9, skillEnhancedLevel: 9 },
    { skillId: 'chr_0025_ardelia_NormalAttack', skillLevel: 9, skillEnhancedLevel: 9 },
    { skillId: 'chr_0025_ardelia_NormalSkill', skillLevel: 10, skillEnhancedLevel: 10 },
    { skillId: 'chr_0025_ardelia_UltimateSkill', skillLevel: 9, skillEnhancedLevel: 11 },
  ] },
  weapon: { templateId: 3269, weaponLv: 90, refineLv: 0 },
  equip: [3, 1, 0, 2].map((key) => ({ key, value: { templateid: key + 1 } })),
};

describe('Enka: аккаунты и билды', () => {
  it('типы аккаунтов: Genshin, HSR и Endfield, остальное не тащим', () => {
    expect(gameOfHoyo(0)).toBe('genshin');
    expect(gameOfHoyo(1)).toBe('hsr');
    expect(gameOfHoyo(3)).toBe('endfield');
    expect(gameOfHoyo(2)).toBeNull();
  });
  it('витрина первой, потом сохранённые от новых к старым', () => {
    const list = listBuilds({ 44: [
      { id: 1, name: 'старый', live: false, avatar_data: {} },
      { id: 5, name: 'новый', live: false, avatar_data: {} },
      { id: 3, name: '', live: true, avatar_data: {} },
    ] });
    expect(list[0].options.map((o) => o.name)).toEqual(['Витрина сейчас', 'новый', 'старый']);
  });
  it('пути картинок Enka', () => {
    expect(ui('/ui/UI_RelicIcon_15005_4.png')).toBe('https://enka.network/ui/UI_RelicIcon_15005_4.png');
    expect(ui('ef/itemicon/a')).toBe('https://enka.network/ui/ef/itemicon/a.png');
    expect(ui('https://cdn.x/y.webp')).toBe('https://cdn.x/y.webp');
    expect(relicSetId('UI_RelicIcon_15005_4')).toBe('15005');
  });
});

describe('Enka: Genshin', () => {
  const p = fromGenshin('10000047', kazuha, dict, [{ id: '10000047', name: 'Кадзуха', r: 5, img: 'x.png' }]);
  it('уровень, созвездия, таланты без бонуса созвездий', () => {
    expect(p.name).toBe('Кадзуха');
    expect(p.catalogId).toBe('10000047');
    expect(p.plan).toMatchObject({ level: 90, cons: 2, talents: [10, 9, 8], weapon: 'Клятва свободы R1' });
    expect(p.card.talents[1]).toEqual({ l: 'Навык', lv: 9, b: 3 });
  });
  it('итоговые статы в процентах', () => {
    expect(p.plan.stats).toEqual({ hp: 20414, atk: 1151, def: 958, em: 737, er: 144.7, cr: 33.4, cd: 75.7, dmg: 61.6 });
  });
  it('артефакты по порядку слотов, сет 4 шт., крит-ценность', () => {
    expect(p.card.gear).toHaveLength(5);
    expect(p.card.gear[0].main).toEqual({ l: 'HP', v: '4780' });
    expect(p.card.gear[0].subs[0]).toEqual({ l: 'Шанс крита', v: '3.9%' });
    expect(p.card.gear[0].lv).toBe(20);
    expect(p.card.sets).toEqual([{ n: 'Изумрудная тень', k: 4 }]);
    expect(p.card.cv).toBe(78);
    expect(p.plan.gear).toBe(2);
    expect(p.card.art).toBe('https://enka.network/ui/UI_Gacha_AvatarImg_Kazuha.png');
  });
  it('оценка артефактов', () => {
    expect(giGearLevel(0, 0)).toBe(0);
    expect(giGearLevel(3, 200)).toBe(1);
    expect(giGearLevel(5, 130)).toBe(3);
    expect(giGearLevel(5, 200)).toBe(4);
  });
});

describe('Enka: Endfield', () => {
  const p = fromEndfield('44', ardelia, dict, [{ id: 'ardelia', name: 'Арделия', en: 'Ardelia', img: 'card.webp' }]);
  it('сопоставляет с каталогом по имени, навыки в порядке приложения', () => {
    expect(p.catalogId).toBe('ardelia');
    expect(p.plan).toMatchObject({ level: 90, cons: 2, talents: [9, 10, 9, 9], weapon: 'Мечта о звездном береге', gear: 3, stats: null });
    expect(p.card.talents[3]).toEqual({ l: 'Ультимейт', lv: 9, b: 2 });
    expect(p.card.weapon.icon).toBe('https://enka.network/ui/ef/itemicon/wpn_funnel_0013.png');
  });
  it('снаряжение по слотам и сет из 3 шт.', () => {
    expect(p.card.gear.map((g) => g.icon.split('/').pop())).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);
    expect(p.card.sets).toEqual([{ n: 'Вечный ксиранит', k: 3 }]);
  });
  it('оценка снаряжения', () => {
    expect(efGearLevel([])).toBe(0);
    expect(efGearLevel([{ r: 3 }, { r: 3 }])).toBe(1);
    expect(efGearLevel([{ r: 5 }])).toBe(2);
  });
});

const sparkle = (rank) => ({
  avatarId: 1501, level: 80, rank, dressedSkinId: 1150101,
  skillTreeList: [{ pointId: 1501001, level: 6 }, { pointId: 1501002, level: 10 }, { pointId: 1501003, level: 9 }, { pointId: 1501004, level: 8 }, { pointId: 1501007, level: 1 }],
  equipment: { tid: 23053, rank: 2, level: 80, _flat: { props: [{ type: 'BaseHP', value: 1058.4 }, { type: 'BaseAttack', value: 582.12 }] } },
  relicList: [
    { tid: 61292, type: 2, level: 15, _flat: { setID: 129, props: [{ type: 'AttackDelta', value: 352.8 }, { type: 'CriticalChance', value: 0.0842 }, { type: 'CriticalDamage', value: 0.1814 }] } },
    { tid: 61291, type: 1, level: 15, _flat: { setID: 129, props: [{ type: 'HPDelta', value: 705.6 }, { type: 'SpeedDelta', value: 4.6 }] } },
  ],
});

describe('Enka: HSR', () => {
  it('уровень, эйдолоны, следы с бонусом эйдолонов, скин', () => {
    const p = fromStarRail('1501', sparkle(3), dict, [{ id: '1501', name: 'Искорка', img: 'cat.png' }]);
    expect(p.name).toBe('Искорка');
    expect(p.plan).toMatchObject({ level: 80, cons: 3, talents: [6, 10, 9, 8], weapon: 'Зачарованные царством огоньков S2', stats: null });
    expect(p.card.talents.map((t) => t.b)).toEqual([1, 2, 0, 0]);
    expect(p.card.art).toBe('https://enka.network/ui/hsr/skin.png');
  });
  it('без эйдолонов — без бонусов; E5 — все', () => {
    expect(fromStarRail('1501', { ...sparkle(0), rank: undefined }, dict).card.talents.map((t) => t.b)).toEqual([0, 0, 0, 0]);
    expect(fromStarRail('1501', sparkle(5), dict).card.talents.map((t) => t.b)).toEqual([1, 2, 2, 2]);
  });
  it('реликвии по слотам: главный стат первый, проценты из долей, сет', () => {
    const p = fromStarRail('1501', sparkle(0), dict);
    expect(p.card.gear.map((g) => g.main)).toEqual([{ l: 'HP', v: '706' }, { l: 'Сила атаки', v: '353' }]);
    expect(p.card.gear[1].subs).toEqual([{ l: 'Шанс крита', v: '8.4%' }, { l: 'Крит. урон', v: '18.1%' }]);
    expect(p.card.gear[0].subs).toEqual([{ l: 'Скорость', v: '4.6' }]);
    expect(p.card.sets).toEqual([{ n: 'Блистательная чародейка', k: 2 }]);
    expect(p.card.weapon.stats).toEqual([{ l: 'HP', v: '1058' }, { l: 'Сила атаки', v: '582' }]);
    expect(p.plan.gear).toBe(1); // не все 6 реликвий
  });
  it('оценка реликвий с порогами HSR', () => {
    expect(hsrGearLevel(0, 0)).toBe(0);
    expect(hsrGearLevel(6, 60)).toBe(2);
    expect(hsrGearLevel(6, 100)).toBe(3);
    expect(hsrGearLevel(6, 140)).toBe(4);
  });
});

describe('Enka: запись в «Развитие»', () => {
  const p = { ...fromGenshin('10000047', kazuha, dict, [{ id: '10000047', name: 'Кадзуха' }]), hash: 'h1', build: { id: '9', name: 'Витрина сейчас', live: true } };
  it('новый персонаж + отметка «есть у меня»', () => {
    const r = mergeBuilds('genshin', { chars: [], owned: {} }, [p], 1000);
    expect(r.added).toEqual(['Кадзуха']);
    expect(r.chars[0]).toMatchObject({ name: 'Кадзуха', level: 90, cons: 2, enka: { key: '10000047', hash: 'h1', at: 1000 } });
    expect(r.owned['10000047']).toEqual({ cons: 2 });
  });
  it('ручной персонаж с тем же именем обновляется, цели и материалы остаются', () => {
    const old = { id: 'c1', name: 'кадзуха', level: 80, levelTarget: 90, talentTargets: [9, 9, 9], targets: { em: 800 }, stats: { em: 500 }, mats: [{ name: 'Перо', have: 1, need: 3 }], note: 'гайд' };
    const r = mergeBuilds('genshin', { chars: [old], owned: { 10000047: { cons: 0, note: 'x' } } }, [p]);
    expect(r.updated).toEqual(['Кадзуха']);
    expect(r.chars).toHaveLength(1);
    expect(r.chars[0]).toMatchObject({ id: 'c1', level: 90, levelTarget: 90, targets: { em: 800 }, note: 'гайд', mats: old.mats });
    expect(r.chars[0].stats.em).toBe(737);
    expect(r.owned['10000047']).toEqual({ cons: 2, note: 'x' });
  });
  it('повторный импорт находит персонажа по Enka, даже если переименовали', () => {
    const first = mergeBuilds('genshin', { chars: [], owned: {} }, [p]);
    first.chars[0].name = 'Кадзу';
    const again = mergeBuilds('genshin', first, [p]);
    expect(again.chars).toHaveLength(1);
    expect(again.chars[0].name).toBe('Кадзу');
  });
});
