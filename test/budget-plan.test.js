import { describe, it, expect } from 'vitest';
import {
  PLAN_LIMITS, PLAN_RECURRING, defaultWallet, planTemplate, planSettingsPatch, limitInBase,
} from '../src/lib/budgetPlan';
import { convert } from '../src/lib/currency';

const fx = { rates: { EUR: 1, RSD: 117, USD: 1.1, RUB: 90 } };
const wallets = [
  { id: 'cash', currency: 'RSD' }, { id: 'card', currency: 'RSD' },
  { id: 'savings', currency: 'RSD' }, { id: 'rub', currency: 'RUB' },
];
const item = (key) => PLAN_RECURRING.find((x) => x.key === key);

describe('план из прежнего приложения', () => {
  it('кошелёк по валюте: рубли — в рублёвый, евро — на карту', () => {
    expect(defaultWallet('RUB', wallets, 'RSD')).toBe('rub');
    expect(defaultWallet('RSD', wallets, 'RSD')).toBe('card');
    expect(defaultWallet('EUR', wallets, 'RSD')).toBe('card');
  });

  it('евро на динарной карте пересчитываются, исходная сумма сохраняется', () => {
    const t = planTemplate(item('subs'), 'card', wallets, 'RSD', fx);
    expect(t).toMatchObject({ currency: 'RSD', amount: 23400, origCurrency: 'EUR', origAmount: 200, category: 'Подписки' });
  });

  it('в своей валюте и без кошелька — без пересчёта', () => {
    const rub = planTemplate(item('ru_taxes'), 'rub', wallets, 'RSD', fx);
    expect(rub).toMatchObject({ currency: 'RUB', amount: 6000 });
    expect(rub.origCurrency).toBeFalsy();
    expect(planTemplate(item('salary_owl'), null, wallets, 'RSD', fx)).toMatchObject({ currency: 'USD', amount: 2950, walletId: null, salary: true });
  });

  it('«Отложить» — перевод в «Отложено»', () => {
    expect(planTemplate(item('savings'), 'card', wallets, 'RSD', fx)).toMatchObject({ type: 'transfer', toWalletId: 'savings', amount: 7000, category: 'Перевод' });
  });

  it('настройки: свои категории не дублируются, старые лимиты остаются', () => {
    const patch = planSettingsPatch({ limits: { Кафе: 5000 }, customCats: [{ id: 'Коты', icon: 'x' }] }, 'RSD');
    expect(patch.customCats.filter((c) => c.id === 'Коты')).toEqual([{ id: 'Коты', icon: 'x' }]);
    expect(patch.limits.Кафе).toBe(5000);
    expect(patch.limits.Продукты).toBe(80000);
    expect(patch.limitCur).toEqual({ Валя: 'RUB', Комиссии: 'EUR' });
    expect(Object.keys(patch.limits)).toHaveLength(PLAN_LIMITS.length + 1);
  });

  it('лимит в своей валюте пересчитывается в основную', () => {
    const settings = planSettingsPatch({}, 'RSD');
    const conv = (v, a, b) => convert(v, a, b, fx);
    expect(limitInBase('Комиссии', settings, 'RSD', conv)).toBeCloseTo(11700);
    expect(limitInBase('Продукты', settings, 'RSD', conv)).toBe(80000);
    expect(limitInBase('Кафе', settings, 'RSD', conv)).toBe(0);
  });
});
