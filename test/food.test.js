import { describe, it, expect } from 'vitest';
import {
  productIndex, needFor, shoppingList, addPurchase, consume, coverage, recipeCost, foodRewards, foodBudget,
  isComplex, fmtQty, itemLine, rankRecipes, FOOD_REWARD, toChecklist, checkedPurchase, removePurchase,
} from '../src/lib/foodMath.js';
import { taskReward } from '../src/game/engine.js';
import PRODUCTS from '../src/food/products.json';
import RECIPES from '../src/food/recipes.json';

const products = [
  { id: 'chicken', name: 'Курица', unit: 'g', pack: 1000, price: 800, aisle: 'meat' },
  { id: 'cheese', name: 'Сыр', unit: 'g', pack: 300, price: 450, aisle: 'dairy' },
  { id: 'eggs', name: 'Яйца', unit: 'pcs', pack: 10, price: 280, aisle: 'dairy' },
  { id: 'salt', name: 'Соль', unit: 'g', pack: 1000, price: 50, aisle: 'spices', staple: true },
  { id: 'cube', name: 'Кубик', unit: 'g', pack: 100, price: 100, aisle: 'spices', gluten: 'risk' },
];
const idx = productIndex(products);
const r1 = { id: 'r1', title: 'Курица с сыром', device: 'multicooker', minutes: 50, ingredients: [{ p: 'chicken', q: 600 }, { p: 'cheese', q: 150 }, { p: 'salt', q: 5 }, { p: 'eggs', q: 2, opt: true }] };
const r2 = { id: 'r2', title: 'Омлет', device: 'stove', minutes: 15, ingredients: [{ p: 'eggs', q: 4 }, { p: 'cheese', q: 200 }] };
const byId = { r1, r2 };

describe('еда: список покупок', () => {
  it('суммирует блюда, пропускает необязательное и уже приготовленное', () => {
    const need = needFor([{ recipeId: 'r1' }, { recipeId: 'r2' }, { recipeId: 'r1', cookedAt: 1 }], byId);
    expect(need).toEqual({ chicken: 600, cheese: 350, salt: 5, eggs: 4 });
  });
  it('вычитает холодильник и округляет до упаковок; специи — отдельно', () => {
    const need = needFor([{ recipeId: 'r1' }, { recipeId: 'r2' }], byId);
    const sl = shoppingList(need, { cheese: { q: 100 } }, idx);
    const cheese = sl.items.find((x) => x.id === 'cheese');
    expect(cheese).toMatchObject({ packs: 1, cost: 450 }); // 350 − 100 = 250 → одна пачка 300 г
    expect(sl.items.map((x) => x.id)).toEqual(['chicken', 'cheese', 'eggs']); // мясо, потом молочное
    expect(sl.check.map((x) => x.id)).toEqual(['salt']);
    expect(sl.total).toBe(800 + 450 + 280);
  });
  it('если дома хватает — в список не попадает, две пачки — когда мало одной', () => {
    const sl = shoppingList({ chicken: 1500, eggs: 4 }, { eggs: { q: 6 } }, idx);
    expect(sl.items).toEqual([expect.objectContaining({ id: 'chicken', packs: 2, cost: 1600 })]);
  });
  it('поправка цены из настроек', () => {
    const i2 = productIndex(products, { chicken: 900 });
    expect(shoppingList({ chicken: 100 }, {}, i2).total).toBe(900);
  });
  it('строка чеклиста с пометкой про глютен', () => {
    const sl = shoppingList({ cube: 10 }, {}, idx);
    expect(itemLine(sl.items[0])).toBe('Кубик — 100 г · ~100 дин · проверить «bez glutena»');
    expect(fmtQty(1500, 'g')).toBe('1,5 кг');
    expect(fmtQty(2, 'pcs')).toBe('2 шт.');
  });
});

describe('еда: холодильник', () => {
  it('купленное добавляет целые упаковки, готовка списывает не ниже нуля', () => {
    const p = addPurchase({ cheese: { q: 100 } }, [{ id: 'cheese', packs: 1, pack: 300 }, { id: 'chicken', packs: 1, pack: 1000 }], 1);
    expect(p.cheese.q).toBe(400);
    expect(p.chicken.q).toBe(1000);
    const patch = consume({ ...p, eggs: { q: 1 } }, r2, 1, 2);
    expect(patch.cheese.q).toBe(200);
    expect(patch.eggs.q).toBe(0);
    expect(patch.chicken).toBeUndefined();
  });
  it('покрытие рецепта продуктами дома (специи не считаются)', () => {
    expect(coverage(r1, {}, idx)).toBe(0);
    expect(coverage(r1, { chicken: { q: 600 } }, idx)).toBe(0.5);
    expect(coverage(r1, { chicken: { q: 600 }, cheese: { q: 500 } }, idx)).toBe(1);
  });
  it('стоимость блюда — доля упаковок', () => {
    expect(recipeCost(r1, idx)).toBe(Math.round(0.6 * 800 + 0.5 * 450));
  });
  it('подбор: из имеющегося — выше, съеденное вчера — ниже', () => {
    const now = Date.now();
    const order = rankRecipes([r1, r2], { pantry: { eggs: { q: 10 }, cheese: { q: 300 } }, idx, now }).map((r) => r.id);
    expect(order[0]).toBe('r2');
    const order2 = rankRecipes([r1, r2], { pantry: { eggs: { q: 10 }, cheese: { q: 300 } }, idx, stats: { r2: { last: now - 864e5 } }, now }).map((r) => r.id);
    expect(order2[0]).toBe('r1');
  });
});

describe('еда: закрытие задачи «Покупки»', () => {
  const items = [
    { id: 'chicken', name: 'Курица', unit: 'g', pack: 1000, packs: 1, cost: 800 },
    { id: 'cheese', name: 'Сыр', unit: 'g', pack: 300, packs: 2, cost: 900 },
  ];
  it('в холодильник идут только отмеченные пункты', () => {
    const cl = toChecklist(items);
    cl[1].done = true;
    expect(checkedPurchase(items, cl).map((x) => x.id)).toEqual(['cheese']);
  });
  it('старые чеклисты без pid — по id f<n> и по тексту; ручные пункты пропускаются', () => {
    const cl = [
      { id: 'f0', text: 'что-то', done: true },
      { id: 'x', text: itemLine(items[1]), done: true },
      { id: 'y', text: 'Хлеб', done: true },
    ];
    expect(checkedPurchase(items, cl).map((x) => x.id)).toEqual(['chicken', 'cheese']);
  });
  it('отмена забирает добавленное, не ниже нуля', () => {
    const pantry = { cheese: { q: 700 }, chicken: { q: 200 } };
    const patch = removePurchase(pantry, [{ id: 'cheese', q: 600 }, { id: 'chicken', q: 1000 }, { id: 'none', q: 5 }], 1);
    expect(patch).toEqual({ cheese: { q: 100, at: 1 }, chicken: { q: 0, at: 1 } });
  });
});

describe('еда: монеты', () => {
  const since = new Date(2026, 10, 30).getTime();
  const at = since + 3600e3;
  it('блюдо 8, сложное +3, из остатков +2', () => {
    expect(isComplex(r1)).toBe(false);
    expect(isComplex(r2)).toBe(true);
    const res = foodRewards({ cooks: [
      { uid: 'a', at, complex: false, leftovers: false },
      { uid: 'a', at, complex: true, leftovers: true },
      { uid: 'b', at, complex: false },
      { uid: 'a', at: since - 1, complex: false },
    ] }, 'a', since);
    expect(res.cookCoins).toBe(8 + 13);
  });
  it('список, бюджет, ревизии и вся неделя', () => {
    const plan = {
      budget: 8000, treats: 1000,
      meals: [{ cookedAt: 1 }, { cookedAt: 1 }, { cookedAt: 1 }],
      shopping: { createdBy: 'a', createdAt: at, boughtBy: 'a', boughtAt: at, spent: 6500 },
      checks: ['a|2026-11-30', 'a|2026-12-01', 'b|2026-12-01'],
    };
    expect(foodBudget(plan)).toBe(7000);
    const res = foodRewards({ cooks: [{ uid: 'a', at }], plan }, 'a', since);
    expect(res).toMatchObject({ planCoins: 2, budgetBonus: 2, checkCoins: 2, fullWeek: 5 });
    expect(res.coins).toBe(FOOD_REWARD.cook + 2 + 2 + 2 + 5);
    // не уложились — бонуса нет; партнёр без готовки — без «всей недели»
    expect(foodRewards({ cooks: [], plan: { ...plan, shopping: { ...plan.shopping, spent: 7500 } } }, 'a', since).budgetBonus).toBe(0);
    expect(foodRewards({ cooks: [{ uid: 'a', at }], plan }, 'b', since)).toMatchObject({ fullWeek: 0, checkCoins: 1 });
  });
  it('задача «Покупки» — фиксированная награда вместо монеты за пункт', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: String(i), text: 'x', done: true }));
    expect(taskReward({ reward: 5, checklist: items })).toBe(5);
    expect(taskReward({ checklist: items })).toBe(20);
  });
});

describe('еда: база', () => {
  const ids = new Set(PRODUCTS.map((p) => p.id));
  it('каждый ингредиент рецепта есть в справочнике, id уникальны', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(100);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    RECIPES.forEach((r) => r.ingredients.forEach((i) => {
      if (!ids.has(i.p)) throw new Error(`${r.id}: нет продукта ${i.p}`);
      expect(i.q).toBeGreaterThan(0);
    }));
  });
  it('в рецептах нет явных продуктов с глютеном', () => {
    const banned = /(^|[^а-я])(манк|кускус|булгур|перлов|ячмен|пшеничн|панировочн)/i;
    RECIPES.forEach((r) => expect(`${r.title} ${r.steps.join(' ')}`).not.toMatch(banned));
  });
  it('в рецептах нет лука', () => {
    const onion = new Set(['onion', 'red_onion', 'leek', 'green_onion']);
    RECIPES.forEach((r) => {
      r.ingredients.forEach((i) => { if (onion.has(i.p)) throw new Error(`${r.id}: лук в ингредиентах`); });
      expect(`${r.title} ${r.steps.join(' ')}`).not.toMatch(/(^|[^а-яё])лук/i);
    });
  });
  it('шаги с нагревом называют прибор', () => {
    const dev = /(мультиварк|сковород|кастрюл|плит|духовк|сотейник|ковш|чайник|микроволн)/i;
    RECIPES.filter((r) => r.device !== 'none').forEach((r) => {
      if (!r.steps.some((st) => dev.test(st))) throw new Error(`${r.id}: не сказано, на чём готовить`);
    });
  });
});
