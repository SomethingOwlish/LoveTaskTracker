// План бюджета, перенесённый из прежнего приложения, и сборка его импорта.
// Чистые функции без Firebase: что именно создастся, видно в тестах и в
// окне «Загрузить план» до нажатия кнопки.
import { convertInput } from './budgetMath';
import { fxRate } from './currency';

// Свои категории расходов (встроенные — Продукты, Коммуналка, Налоги, Связь,
// Комиссии, Другое — уже есть в EXPENSE_CATS).
export const PLAN_CATS = [
  { id: 'Коты', icon: 'fa-solid fa-paw' },
  { id: 'Аптека', icon: 'fa-solid fa-kit-medical' },
  { id: 'Кальян и хобби', icon: 'fa-solid fa-puzzle-piece' },
  { id: 'Развлечения Гуся', icon: 'fa-solid fa-dove' },
  { id: 'Ноготочки', icon: 'fa-solid fa-hand-sparkles' },
  { id: 'Валя', icon: 'fa-solid fa-user' },
  { id: 'Подписки', icon: 'fa-solid fa-repeat' },
  { id: 'Аренда офиса', icon: 'fa-solid fa-building' },
  { id: 'Налоги РФ + Лиса', icon: 'fa-solid fa-landmark' },
  { id: 'Быт', icon: 'fa-solid fa-broom' },
  { id: 'Донаты', icon: 'fa-solid fa-hand-holding-heart' },
];

// Месячные лимиты для трат «по мере жизни». amount — в своей валюте.
export const PLAN_LIMITS = [
  { cat: 'Продукты', amount: 80000, currency: 'RSD' },
  { cat: 'Коты', amount: 35000, currency: 'RSD' },
  { cat: 'Аптека', amount: 15000, currency: 'RSD' },
  { cat: 'Ноготочки', amount: 15000, currency: 'RSD' },
  { cat: 'Кальян и хобби', amount: 10000, currency: 'RSD' },
  { cat: 'Развлечения Гуся', amount: 10000, currency: 'RSD' },
  { cat: 'Быт', amount: 10000, currency: 'RSD' },
  { cat: 'Валя', amount: 20000, currency: 'RUB' },
  { cat: 'Комиссии', amount: 100, currency: 'EUR' },
  { cat: 'Другое', amount: 20000, currency: 'RSD' },
];

// Регулярные платежи: каждый месяц сами встают в «План».
// key — часть id документа, чтобы повторный импорт не создавал дублей.
export const PLAN_RECURRING = [
  { key: 'salary_owl', type: 'income', note: 'Зарплата Совы', category: 'Зарплата', amount: 2950, currency: 'USD', salary: true },
  { key: 'salary_goose', type: 'income', note: 'Зарплата Гуся', category: 'Зарплата', amount: 50000, currency: 'RUB' },
  { key: 'utilities', type: 'expense', note: 'Квартплата', category: 'Коммуналка', amount: 22000, currency: 'RSD' },
  { key: 'taxes', type: 'expense', note: 'Налоги', category: 'Налоги', amount: 48600, currency: 'RSD' },
  { key: 'office', type: 'expense', note: 'Аренда офиса', category: 'Аренда офиса', amount: 4850, currency: 'RSD' },
  { key: 'phone', type: 'expense', note: 'Связь и интернет', category: 'Связь', amount: 5000, currency: 'RSD' },
  { key: 'subs', type: 'expense', note: 'Подписки', category: 'Подписки', amount: 200, currency: 'EUR' },
  { key: 'ru_taxes', type: 'expense', note: 'Налоги РФ + Лиса', category: 'Налоги РФ + Лиса', amount: 6000, currency: 'RUB' },
  { key: 'savings', type: 'transfer', note: 'Отложить', amount: 7000, currency: 'RSD', to: 'savings' },
];

// Разовые операции текущего месяца (суммы потом можно поправить в «Плане»).
export const PLAN_ONE_OFF = [
  { key: 'utilities_extra', type: 'expense', note: 'Доплата за квартплату', category: 'Коммуналка', amount: 12000, currency: 'RSD' },
];

// Кошелёк по умолчанию для валюты: сначала «Карта», потом любой активный
// в этой валюте; если такого нет — в «Карту»/первый кошелёк с пересчётом.
export function defaultWallet(currency, wallets, base) {
  const active = wallets.filter((w) => !w.archived);
  const cur = (w) => w.currency || base;
  const same = active.filter((w) => cur(w) === currency && w.id !== 'savings');
  return (same.find((w) => w.id === 'card') || same[0]
    || active.find((w) => w.id === 'card') || active.find((w) => w.id !== 'savings') || null)?.id || null;
}

// Шаблон операции в валюте выбранного кошелька. Если валюты разные —
// сумма пересчитывается по курсу, исходная сохраняется в origAmount.
// Без кошелька операция остаётся в своей валюте.
export function planTemplate(item, walletId, wallets, base, fx) {
  const w = wallets.find((x) => x.id === walletId);
  const acct = w ? (w.currency || base) : item.currency;
  const t = {
    type: item.type, note: item.note, walletId: w ? w.id : null,
    category: item.type === 'transfer' ? 'Перевод' : item.category,
    fee: 0, feeCategory: item.type === 'income' ? 'Налоги' : 'Комиссии',
  };
  if (item.salary) t.salary = true;
  if (item.type === 'transfer') {
    t.toWalletId = item.to;
    return { ...t, amount: item.amount, currency: acct };
  }
  if (acct === item.currency) return { ...t, amount: item.amount, currency: acct };
  const rate = fxRate(item.currency, acct, fx);
  return { ...t, ...convertInput({ type: item.type, amount: item.amount, fee: 0, origCurrency: item.currency, rate }, acct) };
}

// Что изменится в настройках: свои категории добавляются к уже заведённым,
// лимиты из плана перекрывают старые только по своим категориям.
export function planSettingsPatch(settings, base) {
  const have = new Set((settings.customCats || []).map((c) => c.id));
  const customCats = [...(settings.customCats || []), ...PLAN_CATS.filter((c) => !have.has(c.id))];
  const limits = { ...(settings.limits || {}) };
  const limitCur = { ...(settings.limitCur || {}) };
  PLAN_LIMITS.forEach((l) => {
    limits[l.cat] = l.amount;
    if (l.currency === base) delete limitCur[l.cat]; else limitCur[l.cat] = l.currency;
  });
  return { customCats, limits, limitCur };
}

// Лимит категории в основной валюте (у лимита может быть своя валюта).
export function limitInBase(cat, settings, base, convert) {
  const v = Number(settings?.limits?.[cat]) || 0;
  if (!v) return 0;
  const cur = settings?.limitCur?.[cat] || base;
  return cur === base ? v : convert(v, cur, base);
}
