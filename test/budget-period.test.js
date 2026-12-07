import { describe, it, expect } from 'vitest';
import { salaryStarts, periodOf, inPeriod, prevPeriod, nextPeriod, lastPeriods, planProgress, periodEnd, monthPlan, withPlanEnd, staleSalary } from '../src/lib/budgetMath';

const D = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const starts = salaryStarts([{ date: D(2026, 10, 25) }, { date: D(2026, 11, 24) }, { date: D(2026, 12, 1), planned: true }]);

describe('бюджетный месяц от зарплаты', () => {
  it('запланированная зарплата месяц не открывает', () => {
    expect(starts.map((d) => d.getDate())).toEqual([25, 24]);
  });
  it('текущий период — с последней зарплаты и открыт', () => {
    const p = periodOf(D(2026, 11, 30), starts);
    expect(p.from).toEqual(new Date(2026, 10, 24));
    expect(p.to).toBeNull();
    expect(p.salary).toBe(true);
  });
  it('между зарплатами — закрытый период', () => {
    const p = periodOf(D(2026, 11, 10), starts);
    expect(p.from).toEqual(new Date(2026, 9, 25));
    expect(p.to).toEqual(new Date(2026, 10, 24));
  });
  it('до первой зарплаты — календарный месяц, обрезанный зарплатой', () => {
    const p = periodOf(D(2026, 10, 3), starts);
    expect(p.from).toEqual(new Date(2026, 9, 1));
    expect(p.to).toEqual(new Date(2026, 9, 25));
    expect(prevPeriod(p, starts).from).toEqual(new Date(2026, 8, 1));
    expect(nextPeriod(p, starts).from).toEqual(new Date(2026, 9, 25));
  });
  it('открытый период: факт без конца, план — до того же числа', () => {
    const p = periodOf(D(2026, 11, 30), starts);
    expect(periodEnd(p)).toEqual(new Date(2026, 11, 24));
    expect(inPeriod({ date: D(2027, 1, 5) }, p)).toBe(true);
    expect(inPeriod({ date: D(2027, 1, 5), planned: true }, p)).toBe(false);
    expect(nextPeriod(p, starts)).toBeNull();
  });
  it('последние периоды', () => {
    expect(lastPeriods(3, starts, D(2026, 11, 30)).map((p) => p.from.getDate())).toEqual([1, 25, 24]);
  });
});

describe('план по категориям', () => {
  const plan = (id, amount, d, category = 'Продукты') => ({ id, type: 'expense', planned: true, amount, currency: 'RSD', category, date: D(2026, 11, d) });
  const spend = (amount, category = 'Продукты') => ({ type: 'expense', planned: false, amount, currency: 'RSD', category, items: [] });
  it('трата в категории вычитается из плана', () => {
    expect(planProgress([plan('a', 30000, 25)], [spend(2000), spend(500, 'Кафе')], 'RSD'))
      .toEqual({ a: { plan: 30000, spent: 2000, left: 28000 } });
  });
  it('несколько планов съедаются по очереди', () => {
    const r = planProgress([plan('b', 1000, 28), plan('a', 1000, 25)], [spend(1500)], 'RSD');
    expect(r.a.left).toBe(0);
    expect(r.b.left).toBe(500);
  });
  it('перерасход не уходит в минус', () => {
    expect(planProgress([plan('a', 1000, 25)], [spend(5000)], 'RSD').a).toEqual({ plan: 1000, spent: 1000, left: 0 });
  });
  it('проведённый план не съедает соседний план той же категории', () => {
    // квартплата проведена, доплата за квартплату ещё впереди — её нужно учесть целиком
    const done = { ...spend(22000, 'Коммуналка'), id: 'rec_utilities_2026-11-25', recurringId: 'utilities' };
    const doneManual = { ...spend(3000, 'Коммуналка'), id: 'x1', fromPlan: true };
    const r = planProgress([plan('plan_utilities_extra', 12000, 28, 'Коммуналка')], [done, doneManual], 'RSD');
    expect(r.plan_utilities_extra).toEqual({ plan: 12000, spent: 0, left: 12000 });
  });
  it('налог, удержанный с дохода, не гасит план «Налоги»', () => {
    const salary = { type: 'income', planned: false, amount: 300000, fee: 30000, feeCategory: 'Налоги', currency: 'RSD' };
    const r = planProgress([plan('t', 48600, 28, 'Налоги')], [salary], 'RSD');
    expect(r.t.left).toBe(48600);
  });
});

describe('бюджет месяца: доход − план', () => {
  const D2 = (d) => new Date(2026, 11, d, 12);
  const tx = (o) => ({ currency: 'RSD', fee: 0, items: [], date: D2(10), ...o });
  it('доход (пришёл и ожидается) минус весь план, включая уже проведённое', () => {
    const r = monthPlan([
      tx({ id: 's', type: 'income', amount: 300000, fee: 30000, salary: true }), // пришла зарплата
      tx({ id: 'g', type: 'income', amount: 50000, planned: true }), // ждём
      tx({ id: 'rec_u_1', type: 'expense', amount: 22000, category: 'Коммуналка', recurringId: 'u' }), // проведено из плана
      tx({ id: 'p1', type: 'expense', amount: 4000, category: 'Коты', fromPlan: true, planAmount: 10000 }), // провели остаток
      tx({ id: 'plan_x', type: 'expense', amount: 12000, category: 'Коммуналка', planned: true }),
      tx({ id: 'sv', type: 'transfer', amount: 7000, planned: true, toWalletId: 'savings' }),
      tx({ id: 'o', type: 'expense', amount: 6000, category: 'Коты' }), // обычная трата — не план
    ], 'RSD');
    expect(r).toEqual({ income: 320000, plan: 51000, left: 269000, parts: { planned: 51000, limits: 0, extra: 0 } });
  });
  it('лимиты входят целиком, перерасход и траты без плана — по факту', () => {
    const r = monthPlan([
      tx({ id: 's', type: 'income', amount: 300000 }),
      tx({ id: 'q', type: 'expense', amount: 22000, category: 'Коммуналка', planned: true }),
      tx({ id: 'a', type: 'expense', amount: 48750, category: 'Продукты' }), // из лимита 80 000
      tx({ id: 'b', type: 'expense', amount: 13060, category: 'Развлечения' }), // перерасход лимита 10 000
      tx({ id: 'c', type: 'expense', amount: 7644, category: 'Донаты' }), // без плана и лимита
      tx({ id: 'd', type: 'expense', amount: 500, fee: 100, category: 'Коммуналка' }), // комиссия → «Комиссии»
    ], 'RSD', null, { Продукты: 80000, Развлечения: 10000, Валя: 26000, Коммуналка: 5000 });
    expect(r.parts).toEqual({ planned: 22000, limits: 80000 + 13060 + 26000, extra: 7644 + 100 });
    expect(r.left).toBe(Math.round((300000 - r.plan) * 100) / 100);
  });
});

describe('зарплата пришла не в день регулярного платежа', () => {
  // зарплата пришла 3 декабря, а регулярные платежи — 1-го числа
  const Y = (m) => (m === 1 ? 2027 : 2026);
  const sal = (m, d, planned) => ({ type: 'income', salary: true, planned, date: new Date(Y(m), m - 1, d, 12) });
  const salaries = [sal(12, 3, false), sal(12, 1, true), sal(1, 1, true)].map((x, i) => ({ ...x, id: 's' + i }));
  const st = salaryStarts(salaries);
  const p = withPlanEnd(periodOf(new Date(2026, 11, 7), st), salaries);
  const pl = (m, d, o = {}) => ({ type: 'expense', planned: true, amount: 100, currency: 'RSD', date: new Date(Y(m), m - 1, d, 12), ...o });

  it('план месяца кончается перед следующей зарплатой по плану', () => {
    expect(p.planTo).toEqual(new Date(2027, 0, 1));
    expect(inPeriod(pl(1, 1), p)).toBe(false); // январская квартплата — не в декабрь
    expect(inPeriod(pl(1, 1, { type: 'income', salary: true }), p)).toBe(false);
  });
  it('декабрьские пункты от 1-го (до зарплаты) — в этом месяце', () => {
    expect(inPeriod(pl(12, 1), p)).toBe(true);
    expect(inPeriod(pl(12, 1, { type: 'income' }), p)).toBe(true); // зарплата Гуся ещё ждём
  });
  it('плановая зарплата от 1-го, когда пришла 3-го, — лишняя и не считается', () => {
    const t = { ...salaries[1] };
    expect(staleSalary(t, p)).toBe(true);
    expect(inPeriod(t, p)).toBe(false);
  });
  it('в прошлом (закрытом) месяце просроченное не подтягивается', () => {
    const closed = { from: new Date(2026, 10, 3), to: new Date(2026, 11, 3), salary: true };
    expect(inPeriod(pl(11, 1), closed)).toBe(false);
  });
});
