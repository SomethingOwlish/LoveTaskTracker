/* Планирование еды — чистая логика без Firestore (тестируется отдельно).

   Продукт:  { id, name, sr, unit: g|ml|pcs, pack, price (дин за упаковку), aisle, staple?, gluten?: 'risk' }
   Рецепт:   { id, title, device, minutes, meal[], portions, tags[], ingredients: [{ p, q, opt? }], steps[], source }
             q — на весь рецепт (на двоих), в единицах продукта. portions — на сколько
             приёмов пищи на двоих хватает (суп — обычно на 2–3).
   Холодильник: { [productId]: { q, at } } */

export const PEOPLE = 2;
export const DEFAULT_BUDGET = 8000;
export const DEFAULT_TREATS = 1250;
export const TREATS_CAT = 'Вкусняшки';
export const FOOD_CAT = 'Продукты';

export const DEVICES = {
  multicooker: { label: 'Мультиварка', icon: 'fa-solid fa-bowl-rice' },
  stove: { label: 'Плита', icon: 'fa-solid fa-fire-burner' },
  oven: { label: 'Духовка', icon: 'fa-solid fa-temperature-high' },
  none: { label: 'Без готовки', icon: 'fa-solid fa-leaf' },
};
export const MEALS = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус', dessert: 'Десерт' };
export const TAGS = {
  cheese: 'сырное', light: 'лёгкое', soup: 'суп', porridge: 'каша', meat: 'мясо', chicken: 'курица', fish: 'рыба',
  veg: 'овощи', salad: 'салат', batch: 'впрок', quick: 'быстро', sweet: 'сладкое', legumes: 'бобовые',
};
export const AISLES = [
  ['veg', 'Овощи и зелень'], ['fruit', 'Фрукты'], ['meat', 'Мясо'], ['fish', 'Рыба'], ['dairy', 'Молочное и сыр'],
  ['grocery', 'Крупы и бакалея'], ['canned', 'Консервы и соусы'], ['frozen', 'Заморозка'], ['spices', 'Специи и масло'],
];
const AISLE_ORDER = Object.fromEntries(AISLES.map(([k], i) => [k, i]));

/* ---------- Монеты ---------- */
export const FOOD_REWARD = { cook: 8, complex: 3, leftovers: 2, shopping: 5, inBudget: 2, plan: 2, check: 1, fullWeek: 5 };

// Сложное блюдо — дольше часа или не в мультиварке (плита, духовка).
export const isComplex = (r) => !!r && (r.minutes > 60 || r.device === 'stove' || r.device === 'oven');

/* ---------- Даты ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const dayStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function weekStartOf(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export const weekKey = (d = new Date()) => dayStr(weekStartOf(d));
export function msOf(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts.toMillis) return ts.toMillis();
  if (ts.seconds != null) return ts.seconds * 1000;
  return new Date(ts).getTime();
}
// «сегодня», «вчера», «5 дн. назад», «никогда»
export function agoLabel(ts, now = Date.now()) {
  const ms = msOf(ts);
  if (!ms) return 'ещё не готовили';
  const a = new Date(ms); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  const days = Math.round((b - a) / 864e5);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 30) return `${days} дн. назад`;
  if (days < 365) return `${Math.round(days / 30)} мес. назад`;
  return 'больше года назад';
}

/* ---------- Продукты ---------- */
// Справочник с поправками цен { id: цена }.
export function productIndex(products, prices = {}) {
  const map = {};
  products.forEach((p) => { map[p.id] = prices[p.id] > 0 ? { ...p, price: prices[p.id], basePrice: p.price } : p; });
  return map;
}

const round = (n, step = 1) => Math.round(n / step) * step;
export function fmtQty(q, unit) {
  if (unit === 'pcs') {
    const v = Math.round(q * 10) / 10;
    return `${String(v).replace('.', ',')} шт.`;
  }
  if (q >= 1000) return `${String(Math.round(q / 100) / 10).replace('.', ',')} ${unit === 'g' ? 'кг' : 'л'}`;
  return `${round(q, q >= 100 ? 10 : 1)} ${unit === 'g' ? 'г' : 'мл'}`;
}
export const fmtPack = (p) => fmtQty(p.pack, p.unit);

// Сколько стоит то, что уйдёт в блюдо (доля упаковки), — для подсказки «≈ 450 дин».
export function recipeCost(recipe, idx, mult = 1) {
  return Math.round((recipe.ingredients || []).reduce((s, i) => {
    const p = idx[i.p];
    if (!p || p.staple || i.opt) return s;
    return s + (i.q * mult / p.pack) * p.price;
  }, 0));
}

// Есть ли у рецепта продукты с возможным скрытым глютеном (проверить этикетку).
export const glutenRisks = (recipe, idx) => (recipe.ingredients || []).map((i) => idx[i.p]).filter((p) => p?.gluten === 'risk');

// Какая доля обязательных (не специи) ингредиентов уже есть дома: 0…1.
export function coverage(recipe, pantry = {}, idx = {}) {
  const need = (recipe.ingredients || []).filter((i) => !i.opt && !idx[i.p]?.staple);
  if (!need.length) return 1;
  const have = need.filter((i) => (pantry[i.p]?.q || 0) >= i.q * 0.999).length;
  return have / need.length;
}

/* ---------- Список покупок ---------- */
// Выбранные блюда [{ recipeId, mult? }] → сколько чего нужно { productId: q }.
export function needFor(meals, recipesById) {
  const need = {};
  meals.forEach((m) => {
    const r = recipesById[m.recipeId];
    if (!r || m.cookedAt) return; // приготовленное уже не нужно докупать
    const k = m.mult || 1;
    (r.ingredients || []).forEach((i) => {
      if (i.opt) return;
      need[i.p] = (need[i.p] || 0) + i.q * k;
    });
  });
  return need;
}

/* Нужно минус то, что есть дома, округлённое до целых упаковок.
   Специи и масло (staple) в сумму не входят: их обычно хватает, они идут
   отдельным списком «проверь дома», если в холодильнике их не отметили. */
export function shoppingList(need, pantry = {}, idx = {}) {
  const items = [];
  const check = [];
  Object.entries(need).forEach(([id, q]) => {
    const p = idx[id];
    if (!p) return;
    const has = pantry[id];
    const missing = q - (has?.q || 0);
    if (missing <= 1e-9) return;
    if (p.staple && !has) { check.push({ id, name: p.name, need: q, unit: p.unit }); return; }
    const packs = Math.max(1, Math.ceil(missing / p.pack - 1e-9));
    items.push({
      id, name: p.name, sr: p.sr || '', aisle: p.aisle, unit: p.unit, need: q, have: has?.q || 0,
      packs, pack: p.pack, price: p.price, cost: packs * p.price, gluten: p.gluten || null,
    });
  });
  const byAisle = (a, b) => (AISLE_ORDER[a.aisle] ?? 99) - (AISLE_ORDER[b.aisle] ?? 99) || a.name.localeCompare(b.name, 'ru');
  items.sort(byAisle);
  check.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return { items, check, total: items.reduce((s, x) => s + x.cost, 0) };
}

export function groupByAisle(items) {
  const out = [];
  AISLES.forEach(([k, label]) => {
    const list = items.filter((x) => x.aisle === k);
    if (list.length) out.push({ aisle: k, label, items: list });
  });
  const rest = items.filter((x) => !(x.aisle in AISLE_ORDER));
  if (rest.length) out.push({ aisle: 'other', label: 'Другое', items: rest });
  return out;
}

// Строка пункта чеклиста задачи «Покупки».
export function itemLine(x) {
  const amount = x.packs > 1 ? `${x.packs} × ${fmtQty(x.pack, x.unit)}` : fmtQty(x.pack, x.unit);
  return `${x.name} — ${amount} · ~${x.cost} дин${x.gluten ? ' · проверить «bez glutena»' : ''}`;
}
export const toChecklist = (items, id = (i) => `f${i}`) => items.map((x, i) => ({ id: id(i), text: itemLine(x), done: false }));

// Бюджет на еду = бюджет недели минус отложенное на вкусняшки.
export const foodBudget = (plan) => Math.max(0, (plan?.budget ?? DEFAULT_BUDGET) - (plan?.treats ?? DEFAULT_TREATS));

/* ---------- Холодильник ---------- */
// Купили: каждая позиция добавляет целые упаковки.
export function addPurchase(pantry, items, at = Date.now()) {
  const next = { ...pantry };
  items.forEach((x) => {
    const q = (next[x.id]?.q || 0) + x.packs * x.pack;
    next[x.id] = { q: Math.round(q * 100) / 100, at };
  });
  return next;
}
// Приготовили: списываем ингредиенты (не ниже нуля). Возвращает только изменённое.
export function consume(pantry, recipe, mult = 1, at = Date.now()) {
  const patch = {};
  (recipe.ingredients || []).forEach((i) => {
    const has = pantry[i.p];
    if (!has) return;
    const q = Math.max(0, Math.round((has.q - i.q * mult) * 100) / 100);
    patch[i.p] = { q, at };
  });
  return patch;
}

/* ---------- Подбор ---------- */
// Порядок рецептов в каталоге: что можно приготовить из имеющегося — выше,
// потом мультиварка и сыр, давно не готовленное — выше недавнего.
export function rankRecipes(recipes, { pantry = {}, idx = {}, stats = {}, prefs = {}, now = Date.now() } = {}) {
  const score = (r) => {
    let s = coverage(r, pantry, idx) * 3;
    if (r.device === (prefs.device || 'multicooker')) s += 1;
    if (prefs.cheese !== false && (r.tags || []).includes('cheese')) s += 0.7;
    if ((r.tags || []).includes('light')) s += 0.3;
    const last = msOf(stats[r.id]?.last);
    const days = last ? (now - last) / 864e5 : 60;
    s += Math.min(days, 60) / 60; // не готовили 2 месяца и больше — +1
    if (days < 4) s -= 1.5;       // ели на днях — вниз
    return s;
  };
  return recipes.map((r) => ({ r, s: score(r) })).sort((a, b) => b.s - a.s).map((x) => x.r);
}

export function filterRecipes(recipes, { q = '', device = 'all', tag = 'all', meal = 'all' } = {}) {
  const needle = q.trim().toLowerCase();
  return recipes.filter((r) => (device === 'all' || r.device === device)
    && (tag === 'all' || (r.tags || []).includes(tag))
    && (meal === 'all' || (r.meal || []).includes(meal))
    && (!needle || r.title.toLowerCase().includes(needle)));
}

/* ---------- Монеты за неделю ----------
   cooks — отметки «приготовили» с этой недели: { uid, at, complex, leftovers }
   plan  — план этой недели (foodPlans/{неделя}) */
export function foodRewards({ cooks = [], plan = null } = {}, uid, since) {
  const mine = cooks.filter((c) => c.uid === uid && msOf(c.at) >= since);
  const dishes = mine.map((c) => ({
    id: c.id, title: c.title, at: msOf(c.at),
    coins: FOOD_REWARD.cook + (c.complex ? FOOD_REWARD.complex : 0) + (c.leftovers ? FOOD_REWARD.leftovers : 0),
  })).sort((a, b) => b.at - a.at);
  const cookCoins = dishes.reduce((n, d) => n + d.coins, 0);

  const sh = plan?.shopping;
  const planCoins = sh?.createdBy === uid && msOf(sh.createdAt) >= since ? FOOD_REWARD.plan : 0;
  // сама задача «Покупки» даёт свои 5 монет через поле reward; здесь — бонус за бюджет
  const budgetBonus = sh?.boughtBy === uid && msOf(sh.boughtAt) >= since && sh.spent > 0 && sh.spent <= foodBudget(plan)
    ? FOOD_REWARD.inBudget : 0;
  const checkDays = (plan?.checks || []).filter((k) => k.startsWith(`${uid}|`)).length;
  const checkCoins = checkDays * FOOD_REWARD.check;
  const meals = plan?.meals || [];
  const fullWeek = meals.length >= 3 && meals.every((m) => m.cookedAt) && mine.length > 0 ? FOOD_REWARD.fullWeek : 0;

  return {
    coins: cookCoins + planCoins + budgetBonus + checkCoins + fullWeek,
    dishes, cookCoins, planCoins, budgetBonus, checkDays, checkCoins, fullWeek,
  };
}

/* ---------- Распознавание продуктов ----------
   «курица 1 кг, 6 яиц, сыр, 2 огурца» → [{ raw, name, n, unit, product, options, q }].
   Слова сравниваются по основе (без окончаний), плюс бытовые синонимы
   из aliases справочника: «картошка» → Картофель, «яиц» → Яйца. */
export const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-яčćšđž0-9\s-]/gi, ' ').replace(/\s+/g, ' ').trim();
const ENDINGS = ['ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ов', 'ев', 'ей', 'ой', 'ий', 'ый', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ых', 'их', 'ам', 'ям', 'ах', 'ях', 'ок', 'ек', 'ки', 'ка', 'ку', 'ца', 'цы', 'ец', 'а', 'я', 'ы', 'и', 'у', 'ю', 'о', 'е', 'ь', 'й'];
export function stem(w) {
  const x = norm(w);
  for (const e of ENDINGS) {
    if (x.length - e.length >= 3 && x.endsWith(e)) return x.slice(0, -e.length);
  }
  return x;
}
const wordsOf = (s) => norm(s).split(/[\s-]+/).filter((w) => w.length >= 2);
const sameStem = (a, b) => a.length >= 3 && b.length >= 3 ? (a.startsWith(b) || b.startsWith(a)) : a === b;

// Подходящие продукты для запроса, лучшие первыми.
export function findProducts(query, products, max = 6) {
  const q = norm(query);
  const qStems = wordsOf(q).map(stem);
  if (!qStems.length) return [];
  const scored = [];
  products.forEach((p, order) => {
    let best = 0;
    const terms = [[p.name, 30], [p.sr, 10], ...(p.aliases || []).map((a) => [a, 20])];
    terms.forEach(([t, weight], ti) => {
      if (!t) return;
      const nt = norm(t);
      if (nt === q) { best = Math.max(best, 100 + weight); return; }
      const tStems = wordsOf(nt).map(stem);
      const hit = qStems.every((s) => tStems.some((ts) => sameStem(s, ts)));
      if (!hit) return;
      const first = sameStem(qStems[0], tStems[0]) ? 15 : 0;
      best = Math.max(best, 50 + weight + first - tStems.length * 2 - (ti > 0 ? 1 : 0));
    });
    if (best > 0) scored.push({ p, s: best, order });
  });
  scored.sort((a, b) => b.s - a.s || a.order - b.order);
  return scored.slice(0, max).map((x) => x.p);
}

const UNIT_RE = /(\d+(?:[.,]\d+)?)\s*(кг|килограмм\S*|кило|гр\S*|г|мл|миллилитр\S*|л|литр\S*|шт\S*|уп\S*|пач\S*|банк\S*|пакет\S*)?(?=\s|$)/i;
function unitKind(u) {
  if (!u) return null;
  const x = u.toLowerCase();
  if (/^(кг|кило)/.test(x)) return 'kg';
  if (/^(мл|миллилитр)/.test(x)) return 'ml';
  if (/^(л|литр)/.test(x)) return 'l';
  if (/^г/.test(x)) return 'g';
  if (/^шт/.test(x)) return 'pcs';
  return 'pack';
}

// Сколько это в единицах продукта. n — число из текста (или null), kind — его единица.
export function qtyFor(p, n, kind) {
  if (!p) return n || 1;
  if (n == null) return p.pack; // без количества — одна упаковка
  if (kind === 'kg' || kind === 'l') return p.unit === 'pcs' ? n : n * 1000;
  if (kind === 'g' || kind === 'ml') return p.unit === 'pcs' ? Math.max(1, Math.round(n / (p.piece || 50))) : n;
  if (kind === 'pack') return n * p.pack;
  if (kind === 'pcs' || p.unit === 'pcs') return p.unit === 'pcs' ? n : n * (p.piece || p.pack);
  // голое число: «2 огурца» — штуки, «500 фарша» — граммы, «2 молока» — упаковки
  if (p.piece) return n < 20 ? n * p.piece : n;
  return n <= 10 ? n * p.pack : n;
}

export function parseFoodText(text, products) {
  return String(text || '').split(/[;\n]+|,(?!\d)|\s+и\s+/).map((raw) => raw.trim()).filter(Boolean).map((raw) => {
    const m = raw.match(UNIT_RE);
    const n = m ? Number(m[1].replace(',', '.')) : null;
    const kind = m ? unitKind(m[2]) : null;
    const name = norm(m ? raw.replace(m[0], ' ') : raw).replace(/^(пол|немного|чуть|ещ[её])\s+/, '');
    const options = name ? findProducts(name, products) : [];
    const product = options[0] || null;
    return { raw, name, n, kind, product, options, q: qtyFor(product, n, kind) };
  }).filter((x) => x.name);
}

// Свой продукт, которого нет в справочнике.
export function customProduct(name, kind) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  const unit = kind === 'kg' || kind === 'g' ? 'g' : kind === 'l' || kind === 'ml' ? 'ml' : 'pcs';
  const slug = norm(clean).replace(/\s+/g, '_').slice(0, 40);
  return {
    id: `u_${slug}`, name: clean[0].toUpperCase() + clean.slice(1), sr: '', unit,
    pack: unit === 'pcs' ? 1 : unit === 'g' ? 500 : 1000, price: 0, aisle: 'other', custom: true,
  };
}
