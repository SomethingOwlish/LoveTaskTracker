import { db, auth } from '../firebase';
import {
  collection, doc, addDoc, setDoc, deleteDoc, getDoc, getDocs, onSnapshot, query, where, limit, serverTimestamp, Timestamp,
  increment, arrayUnion, writeBatch, deleteField,
} from 'firebase/firestore';
import { reportError } from './toast';
import { addPurchase, consume, isComplex, toChecklist, weekKey, checkedPurchase, removePurchase } from './foodMath';
import { createTask, updateTask } from './db';
import { saveTx } from './budget';
import BASE_PRODUCTS from '../food/products.json';
import BASE_RECIPES from '../food/recipes.json';

/* Модель:
   foodPlans/{понедельник YYYY-MM-DD} { week, budget, treats, meals: [{ id, recipeId, title, mult, cookedAt, cookedBy }],
                         shopping: { items, check, total, createdAt, createdBy, taskId, boughtAt?, boughtBy?, spent? } | null,
                         checks: ['email|YYYY-MM-DD'] — дни ревизии холодильника }
   foodCooks/{id}      { recipeId, title, uid, at, week, complex, leftovers } — история готовки (монеты недели)
   foodStats/main      { r: { recipeId: { last, n } } } — когда ели последний раз, одним документом
   foodPantry/main     { items: { productId: { q, at } } }
   foodPrices/main     { p: { productId: цена } } — поправки цен справочника
   foodRecipes/{id}    свои рецепты (та же форма, что recipes.json) */

export const PRODUCTS = BASE_PRODUCTS;
export const RECIPES = BASE_RECIPES;

const plansCol = collection(db, 'foodPlans');
const cooksCol = collection(db, 'foodCooks');
const recipesCol = collection(db, 'foodRecipes');
const statsRef = doc(db, 'foodStats', 'main');
const pantryRef = doc(db, 'foodPantry', 'main');
const pricesRef = doc(db, 'foodPrices', 'main');

const one = (ref, cb, map) => onSnapshot(ref, (s) => cb(map(s.exists() ? s.data() : null)), (e) => reportError(e));
const list = (q, cb) => onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => reportError(e));

export const subscribePlan = (week, cb) => one(doc(plansCol, week), cb, (d) => (d ? { id: week, ...d } : null));
export const subscribeStats = (cb) => one(statsRef, cb, (d) => d?.r || {});
export const subscribePantry = (cb) => one(pantryRef, cb, (d) => d?.items || {});
export const subscribePrices = (cb) => one(pricesRef, cb, (d) => d?.p || {});
export const subscribeOwnRecipes = (cb) => list(recipesCol, cb);
export const subscribeCooksSince = (from, cb) => list(query(cooksCol, where('at', '>=', Timestamp.fromDate(from))), cb);

/* ---------- План недели ---------- */
export const savePlan = (week, patch) => setDoc(doc(plansCol, week), { week, ...patch, updatedAt: serverTimestamp() }, { merge: true });

/* ---------- Холодильник ---------- */
export const setPantryItem = (id, q) => setDoc(pantryRef, { items: { [id]: { q: Math.max(0, q), at: Date.now() } } }, { merge: true });
// Ревизия холодильника: отметка дня (монета) в плане недели.
export function markPantryCheck(uid, day = new Date()) {
  const d = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  return setDoc(doc(plansCol, weekKey(day)), { week: weekKey(day), checks: arrayUnion(`${uid}|${d}`) }, { merge: true });
}

/* ---------- Цены ---------- */
export const setPrice = (id, price) => setDoc(pricesRef, { p: { [id]: price > 0 ? price : 0 } }, { merge: true });

/* ---------- Свои рецепты ---------- */
export function saveOwnRecipe(id, r, uid) {
  const data = { ...r, own: true };
  delete data.id;
  if (id) return setDoc(doc(recipesCol, id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
  return addDoc(recipesCol, { ...data, authorUid: uid, createdAt: serverTimestamp() });
}
export const deleteOwnRecipe = (id) => deleteDoc(doc(recipesCol, id));

/* ---------- Покупки ----------
   Список → задача с чеклистом и фиксированной наградой (5 монет, а не по монете
   за каждый пункт). */
export async function createShoppingTask({ plan, list: sl, uid, assigneeUid, budget }) {
  const week = plan.week;
  const [y, m, d] = week.split('-').map(Number);
  const end = new Date(y, m - 1, d + 6);
  const title = `Покупки на неделю ${d}.${String(m).padStart(2, '0')}–${end.getDate()}.${String(end.getMonth() + 1).padStart(2, '0')}`;
  const lines = [`Примерно ${sl.total} дин из ${budget} дин на еду.`];
  if (sl.check.length) lines.push(`Проверить дома: ${sl.check.map((x) => x.name).join(', ')}.`);
  const ref = await createTask({
    title, description: lines.join('\n'), authorUid: uid, assigneeUid: assigneeUid || uid,
    checklist: toChecklist(sl.items), tags: ['еда'], deadline: new Date(y, m - 1, d + 6, 23, 59), reward: 5,
  });
  await savePlan(week, {
    shopping: { items: sl.items, check: sl.check, total: sl.total, createdAt: Timestamp.now(), createdBy: uid, taskId: ref.id },
  });
  return ref.id;
}

// Обновить чеклист уже созданной задачи, если блюда поменялись.
export async function refreshShoppingTask(plan, sl) {
  await savePlan(plan.week, { shopping: { ...plan.shopping, items: sl.items, check: sl.check, total: sl.total } });
  if (plan.shopping?.taskId) await updateTask(plan.shopping.taskId, { checklist: toChecklist(sl.items) });
}

/* Купили: расход в бюджет (категория «Продукты»), продукты — в холодильник. */
export async function markBought({ plan, pantry, spent, walletId, uid, known }) {
  const items = plan.shopping?.items || [];
  if (spent > 0) {
    await saveTx(null, {
      type: 'expense', amount: spent, category: 'Продукты', walletId: walletId || null, date: new Date(),
      note: 'Покупки по плану еды', planned: false,
    }, uid, known);
  }
  const next = addPurchase(pantry, items);
  const batch = writeBatch(db);
  batch.set(pantryRef, { items: next }, { merge: true });
  batch.set(doc(plansCol, plan.week), {
    shopping: { ...plan.shopping, boughtAt: Timestamp.now(), boughtBy: uid, spent: spent || 0 },
  }, { merge: true });
  return batch.commit();
}

/* Приготовили: запись в историю, «последний раз», списание из холодильника,
   отметка в плане (если блюдо было в плане). */
/* ---------- Задача «Покупки» закрыта ----------
   Отмеченные галочкой пункты сами ложатся в холодильник, а потом в шторке
   (ShoppingDoneHost) предлагается внести сумму. Шина — как у тостов. */
const shopListeners = new Set();
export function onShoppingDone(fn) { shopListeners.add(fn); return () => shopListeners.delete(fn); }

const isShoppingTask = (task) => (task.tags || []).includes('еда') && (task.checklist || []).length > 0;

export async function applyShoppingDone(task) {
  if (!isShoppingTask(task)) return null;
  const snap = await getDocs(query(plansCol, where('shopping.taskId', '==', task.id), limit(1)));
  if (snap.empty) return null;
  const plan = { week: snap.docs[0].id, ...snap.docs[0].data() };
  const sh = plan.shopping;
  if (!sh || sh.boughtAt) return null; // уже отметили через «Купили» — второй раз не добавляем
  const items = checkedPurchase(sh.items || [], task.checklist || []);
  const pSnap = await getDoc(pantryRef);
  const pantry = (pSnap.exists() && pSnap.data().items) || {};
  const next = addPurchase(pantry, items);
  const patch = Object.fromEntries(items.map((x) => [x.id, next[x.id]]));
  const added = items.map((x) => ({ id: x.id, q: x.packs * x.pack }));
  const uid = auth.currentUser?.email?.toLowerCase() || task.assigneeUid;
  const batch = writeBatch(db);
  if (items.length) batch.set(pantryRef, { items: patch }, { merge: true });
  batch.set(doc(plansCol, plan.week), {
    shopping: { ...sh, boughtAt: Timestamp.now(), boughtBy: uid, spent: 0, added },
  }, { merge: true });
  await batch.commit();
  const res = { week: plan.week, plan, items, added, estimate: items.reduce((s, x) => s + (x.cost || 0), 0), uid };
  shopListeners.forEach((fn) => fn(res));
  return res;
}

// «Отменить» закрытие задачи: забрать добавленное обратно из холодильника.
export async function revertShoppingDone(res) {
  if (!res) return;
  const pSnap = await getDoc(pantryRef);
  const pantry = (pSnap.exists() && pSnap.data().items) || {};
  const patch = removePurchase(pantry, res.added);
  const batch = writeBatch(db);
  if (Object.keys(patch).length) batch.set(pantryRef, { items: patch }, { merge: true });
  batch.update(doc(plansCol, res.week), {
    'shopping.boughtAt': deleteField(), 'shopping.boughtBy': deleteField(), 'shopping.spent': deleteField(), 'shopping.added': deleteField(),
  });
  await batch.commit();
}

// Сумма из шторки после закрытия задачи: расход в бюджет + бонус «в бюджете».
export async function setShoppingSpent({ res, spent, walletId, known }) {
  if (!(spent > 0)) return;
  await saveTx(null, {
    type: 'expense', amount: spent, category: 'Продукты', walletId: walletId || null, date: new Date(),
    note: 'Покупки по плану еды', planned: false,
  }, res.uid, known);
  await setDoc(doc(plansCol, res.week), { shopping: { spent } }, { merge: true });
}

export async function markCooked({ recipe, uid, pantry, plan, mealId, leftovers, mult = 1 }) {
  const batch = writeBatch(db);
  const now = Timestamp.now();
  const week = weekKey();
  batch.set(doc(cooksCol), {
    recipeId: recipe.id, title: recipe.title, uid, at: now, week, complex: isComplex(recipe), leftovers: !!leftovers,
  });
  batch.set(statsRef, { r: { [recipe.id]: { last: now, n: increment(1) } } }, { merge: true });
  const patch = consume(pantry, recipe, mult);
  if (Object.keys(patch).length) batch.set(pantryRef, { items: patch }, { merge: true });
  if (plan && mealId) {
    const meals = (plan.meals || []).map((m) => (m.id === mealId ? { ...m, cookedAt: now, cookedBy: uid } : m));
    batch.set(doc(plansCol, plan.week), { meals }, { merge: true });
  }
  return batch.commit();
}
