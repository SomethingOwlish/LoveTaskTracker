import { describe, it, expect } from 'vitest';
import { partEffects, reducePlan, monthPlan } from '../src/lib/budgetMath';

const goose = { id: 'g', type: 'income', planned: true, amount: 50000, currency: 'RUB', fee: 0, category: 'Зарплата' };
const part = (amount, x = {}) => ({ id: 'a', type: 'income', planned: false, amount, currency: 'RUB', partOf: 'g', ...x });
const save = (next, prev, plan) => {
  const r = partEffects(next, prev, plan ? [plan] : []);
  return { plan: plan && (r.patches.g === null ? null : { ...plan, ...r.patches.g }), tx: next && { ...next, ...r.part } };
};

describe('ожидаемый доход по частям', () => {
  it('аванс вычитается из зарплаты, доход месяца не задваивается', () => {
    const { plan, tx } = save(part(20000), null, goose);
    expect(plan).toMatchObject({ amount: 30000, received: 20000 });
    expect(monthPlan([plan, tx], 'RUB').income).toBe(50000);
  });
  it('правка части пересчитывает остаток, удаление — возвращает', () => {
    const a = save(part(20000), null, goose);
    const b = save({ ...a.tx, amount: 25000 }, a.tx, a.plan);
    expect(b.plan).toMatchObject({ amount: 25000, received: 25000 });
    expect(save(null, b.tx, b.plan).plan).toMatchObject({ amount: 50000, received: 0 });
    expect(save({ ...b.tx, partOf: null }, b.tx, b.plan)).toMatchObject({ plan: { amount: 50000 }, tx: { partOf: null } });
  });
  it('пришло всё или больше — план закрывается; правка потом ничего не ломает', () => {
    const a = save(part(50000), null, goose);
    expect(a.plan).toBeNull();
    expect(save(part(60000), null, goose).plan).toBeNull();
    expect(partEffects({ ...a.tx, note: 'x' }, a.tx, [])).toEqual({ patches: {}, part: { partOf: 'g', partAmount: 50000, partSalary: false } });
  });
  it('план в рублях на динарном кошельке считается в рублях', () => {
    const plan = { ...goose, amount: 65000, currency: 'RSD', origCurrency: 'RUB', origAmount: 50000, rate: 1.3 };
    const rub = part(28000, { currency: 'RSD', origCurrency: 'RUB', origAmount: 20000, rate: 1.4 });
    expect(save(rub, null, plan).plan).toMatchObject({ amount: 39000, origAmount: 30000, received: 20000 });
    expect(save(part(13000, { currency: 'RSD' }), null, plan).plan).toMatchObject({ origAmount: 40000 });
  });
  it('налог плана уменьшается пропорционально', () => {
    expect(reducePlan({ ...goose, fee: 5000 }, 20000)).toMatchObject({ amount: 30000, fee: 3000 });
  });
  it('месяц начинает только первая часть зарплаты Совы', () => {
    const a = save(part(10000, { salary: true }), null, { ...goose, salary: true });
    expect(a.plan.salary).toBe(false);
    expect(save(null, a.tx, a.plan).plan.salary).toBe(true);
  });
});
