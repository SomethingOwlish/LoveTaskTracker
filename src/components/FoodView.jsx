import { useEffect, useMemo, useState } from 'react';
import { reportError, toast } from '../lib/toast';
import { Sheet, Seg, loadPref, savePref } from './Sheet';
import { Avatar } from './Avatar';
import { ALLOWED_EMAILS, USERS } from '../config';
import { fmtCur } from '../lib/currency';
import { parseMoney, uid6 } from '../lib/util';
import { subscribeTxRange, subscribeWallets } from '../lib/budget';
import {
  PRODUCTS, RECIPES, subscribePlan, subscribeStats, subscribePantry, subscribePrices, subscribeOwnRecipes,
  savePlan, setPantryItem, markPantryCheck, setPrice, saveOwnRecipe, deleteOwnRecipe,
  createShoppingTask, refreshShoppingTask, markBought, markCooked, onShoppingDone, setShoppingSpent,
} from '../lib/food';
import {
  DEVICES, MEALS, TAGS, AISLES, FOOD_REWARD, TREATS_CAT, FOOD_CAT, DEFAULT_BUDGET, DEFAULT_TREATS,
  productIndex, fmtQty, fmtPack, recipeCost, glutenRisks, coverage, needFor, shoppingList, groupByAisle,
  foodBudget, rankRecipes, filterRecipes, agoLabel, isComplex, weekKey, weekStartOf, dayStr, msOf,
} from '../lib/foodMath';

const din = (n) => fmtCur(Math.round(n || 0), 'RSD');
const eaten = (ts) => (msOf(ts) ? `ели ${agoLabel(ts)}` : agoLabel(ts));

/* ---------- Еда: план недели, холодильник, рецепты, покупки ---------- */

export function FoodView({ me, onBack }) {
  const week = weekKey();
  const [plan, setPlan] = useState(undefined);
  const [pantry, setPantry] = useState({});
  const [stats, setStats] = useState({});
  const [prices, setPrices] = useState({});
  const [own, setOwn] = useState([]);
  const [tx, setTx] = useState([]);
  const [wallets, setWallets] = useState([]);
  useEffect(() => {
    const from = weekStartOf();
    const to = new Date(from.getTime() + 7 * 864e5);
    const u = [
      subscribePlan(week, setPlan), subscribePantry(setPantry), subscribeStats(setStats), subscribePrices(setPrices),
      subscribeOwnRecipes(setOwn), subscribeTxRange(from, to, setTx), subscribeWallets(setWallets),
    ];
    return () => u.forEach((f) => f());
  }, [week]);

  const [tab, setTabState] = useState(() => loadPref('foodTab', 'week'));
  const setTab = (t) => { setTabState(t); savePref('foodTab', t); };

  const idx = useMemo(() => productIndex(PRODUCTS, prices), [prices]);
  const recipes = useMemo(() => [...RECIPES, ...own], [own]);
  const byId = useMemo(() => Object.fromEntries(recipes.map((r) => [r.id, r])), [recipes]);
  const p = plan || { week, meals: [], budget: DEFAULT_BUDGET, treats: DEFAULT_TREATS };
  const meals = p.meals || [];
  const list = useMemo(() => shoppingList(needFor(meals, byId), pantry, idx), [meals, byId, pantry, idx]);

  const [open, setOpen] = useState(null); // рецепт в шторке
  const [cook, setCook] = useState(null); // { recipe, mealId }

  const addMeal = (r) => {
    savePlan(week, { budget: p.budget ?? DEFAULT_BUDGET, treats: p.treats ?? DEFAULT_TREATS, meals: [...meals, { id: uid6(), recipeId: r.id, title: r.title, cookedAt: null, cookedBy: null }] })
      .then(() => toast(`«${r.title}» — в плане недели`)).catch(reportError);
  };
  const removeMeal = (id) => savePlan(week, { meals: meals.filter((m) => m.id !== id) }).catch(reportError);

  const ctx = {
    me, week, plan: p, meals, pantry, stats, idx, recipes, byId, list, tx, wallets,
    addMeal, removeMeal, openRecipe: setOpen, cook: (recipe, mealId) => setCook({ recipe, mealId }), setTab,
  };

  return (
    <div>
      <div className="row food-head">
        <button className="btn btn-ghost btn-sm" style={{ flex: 'none' }} onClick={onBack}><i className="fa-solid fa-chevron-left" /> Бюджет</button>
        <h2 className="food-title"><i className="fa-solid fa-bowl-food" /> Еда</h2>
      </div>
      <Seg value={tab} onChange={setTab} className="mb"
        options={[['week', 'Неделя'], ['fridge', 'Дома'], ['recipes', 'Рецепты'], ['shop', `Купить${list.items.length ? ` ${list.items.length}` : ''}`]]} />

      {plan === undefined && <div className="empty"><i className="fa-solid fa-spinner fa-spin" /></div>}
      {plan !== undefined && tab === 'week' && <WeekTab ctx={ctx} />}
      {plan !== undefined && tab === 'fridge' && <FridgeTab ctx={ctx} />}
      {plan !== undefined && tab === 'recipes' && <RecipesTab ctx={ctx} />}
      {plan !== undefined && tab === 'shop' && <ShopTab ctx={ctx} />}

      {open && <RecipeSheet ctx={ctx} recipe={open} onClose={() => setOpen(null)} />}
      {cook && <CookSheet ctx={ctx} {...cook} onClose={() => setCook(null)} />}
    </div>
  );
}

/* ---------- Неделя ---------- */
function WeekTab({ ctx }) {
  const { plan, meals, byId, idx, stats, list, tx, week, me } = ctx;
  const [edit, setEdit] = useState(false);
  const budget = foodBudget(plan);
  const spentFood = tx.filter((t) => t.type === 'expense' && !t.planned && t.category === FOOD_CAT).reduce((s, t) => s + (t.amount || 0), 0);
  const spentTreats = tx.filter((t) => t.type === 'expense' && !t.planned && t.category === TREATS_CAT).reduce((s, t) => s + (t.amount || 0), 0);
  const cooked = meals.filter((m) => m.cookedAt).length;
  const today = dayStr(new Date());
  const checkedToday = (plan.checks || []).includes(`${me.uid}|${today}`);
  const [y, m, d] = week.split('-').map(Number);
  const end = new Date(y, m - 1, d + 6);

  return (
    <div>
      <div className="card food-budget">
        <div className="row" style={{ alignItems: 'baseline' }}>
          <div className="l">Неделя {d}.{String(m).padStart(2, '0')}–{end.getDate()}.{String(end.getMonth() + 1).padStart(2, '0')}</div>
          <button className="btn btn-ghost btn-sm" style={{ flex: 'none' }} onClick={() => setEdit(true)}><i className="fa-solid fa-pen" /> Бюджет</button>
        </div>
        <Bar label={<><i className="fa-solid fa-basket-shopping" /> Еда</>} sum={spentFood || list.total} cap={budget}
          note={spentFood ? 'потрачено' : list.total ? 'по списку' : ''} />
        <Bar label={<><i className="fa-solid fa-cookie-bite" /> Вкусняшки</>} sum={spentTreats} cap={plan.treats ?? DEFAULT_TREATS} />
        <p className="hint" style={{ marginBottom: 0 }}>
          Всего {din(plan.budget ?? DEFAULT_BUDGET)} в неделю, из них {din(plan.treats ?? DEFAULT_TREATS)} отложено на вкусняшки (категория «{TREATS_CAT}»).
        </p>
      </div>

      <div className="section-title">Блюда недели{meals.length ? ` · приготовлено ${cooked} из ${meals.length}` : ''}</div>
      {meals.length === 0 && <p className="empty" style={{ padding: 20 }}>Пока пусто. Выбери рецепты — и появится список покупок.</p>}
      {meals.map((mm) => {
        const r = byId[mm.recipeId];
        return (
          <div key={mm.id} className={`task food-meal ${mm.cookedAt ? 'done' : ''}`} role="button" tabIndex={0} onClick={() => r && ctx.openRecipe(r)}>
            <div className="task-top">
              <h3>{mm.title}</h3>
              {r && <span className="dim food-cost">≈ {din(recipeCost(r, idx))}</span>}
            </div>
            <div className="chips food-meta">
              {r && <DeviceChip r={r} />}
              {r?.portions > 1 && <span className="chip tiny">на {r.portions} раза</span>}
              <span className="dim">{eaten(stats[mm.recipeId]?.last)}</span>
              <span style={{ flex: 1 }} />
              {mm.cookedAt
                ? <span className="chip tiny"><Avatar email={mm.cookedBy} /> приготовлено</span>
                : <>
                  <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); ctx.removeMeal(mm.id); }} aria-label="Убрать"><i className="fa-solid fa-xmark" /></button>
                  {r && <button className="btn btn-sm btn-accent" onClick={(e) => { e.stopPropagation(); ctx.cook(r, mm.id); }}><i className="fa-solid fa-utensils" /> Приготовили</button>}
                </>}
            </div>
          </div>
        );
      })}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => ctx.setTab('recipes')}><i className="fa-solid fa-plus" /> Блюдо</button>
        <button className="btn" onClick={() => ctx.setTab('shop')}><i className="fa-solid fa-cart-shopping" /> Купить{list.total ? ` · ${din(list.total)}` : ''}</button>
      </div>

      <div className="section-title">Монеты за еду</div>
      <p className="hint">
        Приготовить блюдо — {FOOD_REWARD.cook} (сложное +{FOOD_REWARD.complex}, из того, что было дома, +{FOOD_REWARD.leftovers}) ·
        покупки — {FOOD_REWARD.shopping} (+{FOOD_REWARD.inBudget}, если уложились) · список на неделю — {FOOD_REWARD.plan} ·
        ревизия холодильника — {FOOD_REWARD.check} в день · всё из плана приготовлено — +{FOOD_REWARD.fullWeek}.
      </p>
      {!checkedToday && <button className="btn btn-block" onClick={() => ctx.setTab('fridge')}><i className="fa-solid fa-snowflake" /> Сделать ревизию холодильника (+{FOOD_REWARD.check})</button>}

      {edit && <BudgetSheet plan={plan} week={week} onClose={() => setEdit(false)} />}
    </div>
  );
}

function Bar({ label, sum, cap, note }) {
  const over = cap > 0 && sum > cap;
  return (
    <div className={`food-bar ${over ? 'over' : ''}`}>
      <div className="food-bar-top">
        <span>{label}</span>
        <span className="food-bar-sum">{din(sum)}<small> / {din(cap)}{note ? ` ${note}` : ''}</small></span>
      </div>
      <span className="cat-track"><span style={{ width: `${cap ? Math.min(100, (sum / cap) * 100) : 0}%` }} /></span>
    </div>
  );
}

function BudgetSheet({ plan, week, onClose }) {
  const [budget, setBudget] = useState(String(plan.budget ?? DEFAULT_BUDGET));
  const [treats, setTreats] = useState(String(plan.treats ?? DEFAULT_TREATS));
  const save = () => {
    const b = parseMoney(budget); const t = parseMoney(treats);
    savePlan(week, { budget: Number.isFinite(b) ? b : DEFAULT_BUDGET, treats: Number.isFinite(t) ? t : DEFAULT_TREATS, meals: plan.meals || [] }).catch(reportError);
    onClose();
  };
  return (
    <Sheet title="Бюджет недели" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" onClick={save}>Сохранить</button></>}>
      <div className="field"><label>Всего на неделю, дин (на двоих)</label><input className="input" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></div>
      <div className="field">
        <label>Из них на вкусняшки, дин</label>
        <input className="input" inputMode="decimal" value={treats} onChange={(e) => setTreats(e.target.value)} />
        <div className="chips" style={{ marginTop: 6 }}>
          {[1000, 1250, 1500].map((v) => <button key={v} type="button" className={`chip pick ${Number(treats) === v ? 'on' : ''}`} onClick={() => setTreats(String(v))}>{v}</button>)}
        </div>
      </div>
      <p className="hint">На продукты по рецептам остаётся {din(Math.max(0, (parseMoney(budget) || 0) - (parseMoney(treats) || 0)))}.</p>
    </Sheet>
  );
}

function DeviceChip({ r }) {
  const dv = DEVICES[r.device] || DEVICES.none;
  return <span className="chip tiny"><i className={dv.icon} /> {dv.label} · {r.minutes} мин</span>;
}

/* ---------- Рецепты ---------- */
function RecipesTab({ ctx }) {
  const { recipes, pantry, idx, stats, meals } = ctx;
  const [q, setQ] = useState('');
  const [device, setDevice] = useState('all');
  const [tag, setTag] = useState('all');
  const [meal, setMeal] = useState('all');
  const [editor, setEditor] = useState(null);
  const ranked = useMemo(() => rankRecipes(recipes, { pantry, idx, stats }), [recipes, pantry, idx, stats]);
  const shown = filterRecipes(ranked, { q, device, tag, meal });
  const inPlan = new Set(meals.map((m) => m.recipeId));

  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти блюдо…" />
        <button className="btn" style={{ flex: 'none' }} onClick={() => setEditor('new')}><i className="fa-solid fa-plus" /> Свой</button>
      </div>
      <div className="chips food-filter">
        {[['all', 'Любая техника'], ...Object.entries(DEVICES).map(([k, v]) => [k, v.label])].map(([k, l]) => (
          <button key={k} type="button" className={`chip pick ${device === k ? 'on' : ''}`} onClick={() => setDevice(k)}>{l}</button>
        ))}
      </div>
      <div className="chips food-filter">
        {[['all', 'Любое время'], ...Object.entries(MEALS)].map(([k, l]) => (
          <button key={k} type="button" className={`chip pick ${meal === k ? 'on' : ''}`} onClick={() => setMeal(k)}>{l}</button>
        ))}
      </div>
      <div className="chips food-filter">
        {[['all', 'Всё'], ...Object.entries(TAGS)].map(([k, l]) => (
          <button key={k} type="button" className={`chip pick ${tag === k ? 'on' : ''}`} onClick={() => setTag(k)}>{l}</button>
        ))}
      </div>
      <p className="hint">{shown.length} из {recipes.length}. Выше — то, что можно приготовить из имеющегося, мультиварка, сырное и давно не готовленное. Всё без глютена.</p>
      {shown.map((r) => {
        const cov = coverage(r, pantry, idx);
        const risks = glutenRisks(r, idx);
        return (
          <div key={r.id} className="task food-recipe" role="button" tabIndex={0} onClick={() => ctx.openRecipe(r)}>
            <div className="task-top">
              <h3>{r.title}</h3>
              <span className="dim food-cost">≈ {din(recipeCost(r, idx))}</span>
            </div>
            <div className="chips food-meta">
              <DeviceChip r={r} />
              {cov >= 1 ? <span className="chip tiny good">всё есть</span> : cov > 0 ? <span className="chip tiny">есть {Math.round(cov * 100)}%</span> : null}
              {(r.tags || []).includes('cheese') && <span className="chip tiny">🧀</span>}
              {risks.length > 0 && <span className="chip tiny warn" title="Проверить этикетку"><i className="fa-solid fa-wheat-awn-circle-exclamation" /></span>}
              {r.own && <span className="chip tiny">свой</span>}
              <span className="dim">{eaten(stats[r.id]?.last)}</span>
              <span style={{ flex: 1 }} />
              <button className={`btn btn-sm ${inPlan.has(r.id) ? '' : 'btn-accent'}`} onClick={(e) => { e.stopPropagation(); ctx.addMeal(r); }}>
                <i className={inPlan.has(r.id) ? 'fa-solid fa-check' : 'fa-solid fa-plus'} /> {inPlan.has(r.id) ? 'Ещё раз' : 'В план'}
              </button>
            </div>
          </div>
        );
      })}
      {editor && <RecipeEditor ctx={ctx} recipe={editor === 'new' ? null : editor} onClose={() => setEditor(null)} />}
    </div>
  );
}

function RecipeSheet({ ctx, recipe: r, onClose }) {
  const { idx, pantry, stats } = ctx;
  const [editing, setEditing] = useState(false);
  const st = stats[r.id];
  const risks = glutenRisks(r, idx);
  if (editing) return <RecipeEditor ctx={ctx} recipe={r} onClose={() => { setEditing(false); onClose(); }} />;
  return (
    <Sheet title={r.title} onClose={onClose}
      footer={<>
        <button className="btn" onClick={() => { ctx.addMeal(r); onClose(); }}><i className="fa-solid fa-plus" /> В план</button>
        <button className="btn btn-accent" onClick={() => { onClose(); ctx.cook(r, null); }}><i className="fa-solid fa-utensils" /> Приготовили</button>
      </>}>
      <div className="chips mb">
        <DeviceChip r={r} />
        <span className="chip tiny">{r.portions > 1 ? `на ${r.portions} приёма` : 'на один приём'} · на двоих</span>
        {(r.meal || []).map((m) => <span key={m} className="chip tiny">{MEALS[m]}</span>)}
        {(r.tags || []).map((t) => <span key={t} className="chip tiny">{TAGS[t] || t}</span>)}
      </div>
      <p className="hint">{st?.n ? `Готовили ${st.n} раз, последний — ${agoLabel(st.last)}.` : 'Ещё не готовили.'} Продукты ≈ {din(recipeCost(r, idx))}.</p>
      {risks.length > 0 && <p className="hint bad"><i className="fa-solid fa-wheat-awn-circle-exclamation" /> Проверь на этикетке «bez glutena»: {risks.map((x) => x.name.toLowerCase()).join(', ')}.</p>}
      <div className="section-title">Продукты</div>
      <ul className="food-ings">
        {(r.ingredients || []).map((i, n) => {
          const pr = idx[i.p];
          const has = (pantry[i.p]?.q || 0) >= i.q * 0.999;
          return (
            <li key={n} className={has ? 'has' : ''}>
              <i className={has ? 'fa-solid fa-check' : 'fa-regular fa-circle'} />
              <span>{pr?.name || i.p}{i.opt ? ' (по желанию)' : ''}</span>
              <span className="dim">{pr ? fmtQty(i.q, pr.unit) : i.q}</span>
            </li>
          );
        })}
      </ul>
      <div className="section-title">Как готовить</div>
      <ol className="food-steps">{(r.steps || []).map((s, n) => <li key={n}>{s}</li>)}</ol>
      {r.source && <p className="hint"><a href={r.source} target="_blank" rel="noopener noreferrer">Источник</a></p>}
      {r.own && (
        <div className="row">
          <button className="btn" onClick={() => setEditing(true)}><i className="fa-solid fa-pen" /> Изменить</button>
          <button className="btn btn-ghost" style={{ color: 'var(--bad)' }} onClick={() => {
            if (!confirm('Удалить рецепт?')) return;
            deleteOwnRecipe(r.id).catch(reportError); onClose();
          }}>Удалить</button>
        </div>
      )}
    </Sheet>
  );
}

function CookSheet({ ctx, recipe, mealId, onClose }) {
  const [leftovers, setLeftovers] = useState(false);
  const [busy, setBusy] = useState(false);
  const complex = isComplex(recipe);
  const coins = FOOD_REWARD.cook + (complex ? FOOD_REWARD.complex : 0) + (leftovers ? FOOD_REWARD.leftovers : 0);
  // блюдо из каталога, которое стоит в плане и ещё не приготовлено, — отметим и в плане
  const planMeal = mealId || ctx.meals.find((m) => m.recipeId === recipe.id && !m.cookedAt)?.id || null;
  const mult = ctx.meals.find((m) => m.id === planMeal)?.mult || 1;
  const used = (recipe.ingredients || []).filter((i) => (ctx.pantry[i.p]?.q || 0) > 0);
  const go = () => {
    setBusy(true);
    markCooked({ recipe, uid: ctx.me.uid, pantry: ctx.pantry, plan: ctx.plan, mealId: planMeal, leftovers, mult })
      .then(() => { toast(`Приготовлено! +${coins} монет`); onClose(); })
      .catch((e) => { setBusy(false); reportError(e); });
  };
  return (
    <Sheet title="Приготовили" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" disabled={busy} onClick={go}><i className="fa-solid fa-utensils" /> Готово · +{coins}</button></>}>
      <p><b>{recipe.title}</b></p>
      <label className="food-check">
        <input type="checkbox" checked={leftovers} onChange={(e) => setLeftovers(e.target.checked)} />
        <span>Готовили в основном из того, что уже было дома (+{FOOD_REWARD.leftovers})</span>
      </label>
      {complex && <p className="hint">Сложное блюдо (дольше часа или не в мультиварке): +{FOOD_REWARD.complex}.</p>}
      {used.length > 0
        ? <p className="hint">Из холодильника спишется: {used.map((i) => `${ctx.idx[i.p]?.name.toLowerCase()} ${fmtQty(i.q * mult, ctx.idx[i.p]?.unit)}`).join(', ')}.</p>
        : <p className="hint">В холодильнике этих продуктов не отмечено — списывать нечего.</p>}
    </Sheet>
  );
}

/* Свой рецепт: название, техника, продукты из справочника, шаги. */
function RecipeEditor({ ctx, recipe, onClose }) {
  const [title, setTitle] = useState(recipe?.title || '');
  const [device, setDevice] = useState(recipe?.device || 'multicooker');
  const [minutes, setMinutes] = useState(String(recipe?.minutes || 60));
  const [portions, setPortions] = useState(String(recipe?.portions || 1));
  const [meal, setMeal] = useState(recipe?.meal || ['dinner']);
  const [tags, setTags] = useState(recipe?.tags || []);
  const [ings, setIngs] = useState(recipe?.ingredients || []);
  const [steps, setSteps] = useState((recipe?.steps || []).join('\n'));
  const [pick, setPick] = useState('');
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const found = pick.trim().length >= 2 ? PRODUCTS.filter((x) => x.name.toLowerCase().includes(pick.trim().toLowerCase())).slice(0, 6) : [];
  const save = () => {
    if (!title.trim() || !ings.length) return;
    saveOwnRecipe(recipe?.own ? recipe.id : null, {
      title: title.trim(), device, minutes: Number(minutes) || 30, portions: Number(portions) || 1, meal, tags,
      ingredients: ings.filter((i) => i.q > 0), steps: steps.split('\n').map((s) => s.trim()).filter(Boolean), source: null,
    }, ctx.me.uid).then(() => toast('Рецепт сохранён')).catch(reportError);
    onClose();
  };
  return (
    <Sheet title={recipe?.own ? 'Свой рецепт' : 'Новый рецепт'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" disabled={!title.trim() || !ings.length} onClick={save}>Сохранить</button></>}>
      <div className="field"><label>Название</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Гречка с курицей и сыром" /></div>
      <div className="field">
        <label>Техника</label>
        <div className="chips">{Object.entries(DEVICES).map(([k, v]) => <button key={k} type="button" className={`chip pick ${device === k ? 'on' : ''}`} onClick={() => setDevice(k)}><i className={v.icon} /> {v.label}</button>)}</div>
      </div>
      <div className="row">
        <div className="field"><label>Минут</label><input className="input" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
        <div className="field"><label>Хватит на приёмов</label><input className="input" inputMode="numeric" value={portions} onChange={(e) => setPortions(e.target.value)} /></div>
      </div>
      <div className="field">
        <label>Когда едим</label>
        <div className="chips">{Object.entries(MEALS).map(([k, l]) => <button key={k} type="button" className={`chip pick ${meal.includes(k) ? 'on' : ''}`} onClick={() => toggle(meal, setMeal, k)}>{l}</button>)}</div>
      </div>
      <div className="field">
        <label>Метки</label>
        <div className="chips">{Object.entries(TAGS).map(([k, l]) => <button key={k} type="button" className={`chip pick ${tags.includes(k) ? 'on' : ''}`} onClick={() => toggle(tags, setTags, k)}>{l}</button>)}</div>
      </div>
      <div className="field">
        <label>Продукты (на двоих, на весь рецепт)</label>
        {ings.map((i, n) => {
          const pr = ctx.idx[i.p];
          return (
            <div key={i.p} className="row food-ing-row">
              <span>{pr?.name || i.p}</span>
              <input className="input" inputMode="decimal" value={i.q} onChange={(e) => setIngs(ings.map((x, k) => (k === n ? { ...x, q: parseMoney(e.target.value) || 0 } : x)))} />
              <span className="dim" style={{ flex: 'none', width: 34 }}>{pr?.unit === 'pcs' ? 'шт' : pr?.unit === 'g' ? 'г' : 'мл'}</span>
              <button type="button" className="btn btn-ghost btn-sm" style={{ flex: 'none' }} onClick={() => setIngs(ings.filter((_, k) => k !== n))}>×</button>
            </div>
          );
        })}
        <input className="input" value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Добавить продукт: начни писать…" />
        {found.length > 0 && (
          <div className="chips" style={{ marginTop: 6 }}>
            {found.map((x) => <button key={x.id} type="button" className="chip pick" onClick={() => { if (!ings.some((i) => i.p === x.id)) setIngs([...ings, { p: x.id, q: x.unit === 'pcs' ? 1 : 100 }]); setPick(''); }}>{x.name}</button>)}
          </div>
        )}
      </div>
      <div className="field"><label>Шаги (каждый с новой строки)</label><textarea className="input" rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} /></div>
    </Sheet>
  );
}

/* ---------- Холодильник ---------- */
function FridgeTab({ ctx }) {
  const { pantry, idx, me, plan } = ctx;
  const [pick, setPick] = useState('');
  const [edit, setEdit] = useState(null); // { id, v } — ручной ввод количества
  // Продукты, которые трогали на этом экране, не исчезают, даже если дошли до нуля, —
  // чтобы строки не прыгали под пальцем; уйдут при следующем открытии.
  const [touched, setTouched] = useState(() => new Set());
  const touch = (id) => setTouched((t) => (t.has(id) ? t : new Set(t).add(id)));
  const setQ = (id, q) => { touch(id); setPantryItem(id, q).catch(reportError); };
  const have = Object.entries(pantry)
    .filter(([id, v]) => idx[id] && (v.q > 0 || touched.has(id)))
    .map(([id, v]) => ({ ...idx[id], q: v.q }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru')); // порядок не зависит от того, что меняли последним
  const found = pick.trim().length >= 2 ? PRODUCTS.filter((x) => x.name.toLowerCase().includes(pick.trim().toLowerCase())).slice(0, 8) : [];
  const today = dayStr(new Date());
  const checked = (plan.checks || []).includes(`${me.uid}|${today}`);
  const step = (x) => (x.unit === 'pcs' ? 1 : x.pack >= 500 ? 100 : 50);
  const unitLabel = (u) => (u === 'pcs' ? 'шт' : u === 'g' ? 'г' : 'мл');
  const commit = () => {
    if (!edit) return;
    if (!edit.v.trim()) { setEdit(null); return; }
    const n = parseMoney(edit.v);
    if (n != null && !Number.isNaN(n) && n >= 0) setQ(edit.id, n);
    setEdit(null);
  };

  return (
    <div>
      <p className="hint">Отметь, что есть дома — рецепты, которые из этого получаются, поднимутся выше, а в покупки попадёт только недостающее. Купленное (закрытая задача «Покупки») и приготовленное учитывается само. Нажми на количество, чтобы ввести его вручную.</p>
      <input className="input mb" value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Добавить продукт: начни писать…" />
      {found.length > 0 && (
        <div className="chips mb">
          {found.map((x) => <button key={x.id} type="button" className="chip pick" onClick={() => { setQ(x.id, (pantry[x.id]?.q || 0) + x.pack); setPick(''); }}>
            + {x.name} <span className="dim">{fmtPack(x)}</span>
          </button>)}
        </div>
      )}
      {have.length === 0 && <p className="empty" style={{ padding: 20 }}>Холодильник пуст — или его ещё не заполнили.</p>}
      {groupByAisle(have).map((g) => (
        <div key={g.aisle}>
          <div className="section-title">{g.label}</div>
          {g.items.map((x) => (
            <div key={x.id} className={`food-pantry-row ${x.q > 0 ? '' : 'dim'}`}>
              <span className="food-pantry-name">{x.name}</span>
              <button className="btn btn-sm btn-ghost" disabled={x.q <= 0} onClick={() => setQ(x.id, x.q - step(x))}>−</button>
              {edit?.id === x.id
                ? <span className="food-pantry-q food-pantry-edit">
                  <input className="input" inputMode="decimal" autoFocus value={edit.v}
                    onChange={(e) => setEdit({ id: x.id, v: e.target.value })} onBlur={commit}
                    onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEdit(null); }} />
                  <small className="dim">{unitLabel(x.unit)}</small>
                </span>
                : <button type="button" className="food-pantry-q as-btn" title="Ввести вручную"
                  onClick={() => setEdit({ id: x.id, v: String(Math.round(x.q * 100) / 100).replace('.', ',') })}>{fmtQty(x.q, x.unit)}</button>}
              <button className="btn btn-sm btn-ghost" onClick={() => setQ(x.id, x.q + step(x))}>+</button>
              <button className="btn btn-sm btn-ghost" title="Закончилось" disabled={x.q <= 0} onClick={() => setQ(x.id, 0)}><i className="fa-solid fa-trash-can" /></button>
            </div>
          ))}
        </div>
      ))}
      <button className="btn btn-block" style={{ marginTop: 16 }} disabled={checked}
        onClick={() => markPantryCheck(me.uid).then(() => toast(`Ревизия засчитана: +${FOOD_REWARD.check}`)).catch(reportError)}>
        <i className="fa-solid fa-clipboard-check" /> {checked ? 'Ревизия сегодня уже есть' : `Ревизия сделана (+${FOOD_REWARD.check})`}
      </button>
    </div>
  );
}

/* ---------- Покупки ---------- */
function ShopTab({ ctx }) {
  const { list, plan, me, week } = ctx;
  const sh = plan.shopping;
  const budget = foodBudget(plan);
  const [assignee, setAssignee] = useState(me.uid);
  const [busy, setBusy] = useState(false);
  const [bought, setBought] = useState(false);
  const [priceOf, setPriceOf] = useState(null);
  const changed = sh && !sh.boughtAt && (sh.total !== list.total || (sh.items || []).length !== list.items.length);

  const create = () => {
    setBusy(true);
    createShoppingTask({ plan: { ...plan, week }, list, uid: me.uid, assigneeUid: assignee, budget })
      .then(() => toast(`Задача на покупки создана · +${FOOD_REWARD.plan}`))
      .catch(reportError).finally(() => setBusy(false));
  };

  if (!plan.meals?.length && !sh) return <p className="empty">Сначала добавь блюда в план недели — список посчитается сам.</p>;

  return (
    <div>
      <div className={`card food-total ${list.total > budget ? 'over' : ''}`}>
        <div className="n">≈ {din(list.total)}</div>
        <div className="l">из {din(budget)} на еду{list.total > budget ? ' — не влезает, убери блюдо или подними бюджет' : ''}</div>
      </div>

      {list.items.length === 0 && !sh?.boughtAt && <p className="empty" style={{ padding: 20 }}>Всё уже есть дома 🎉</p>}
      {groupByAisle(list.items).map((g) => (
        <div key={g.aisle}>
          <div className="section-title">{g.label}</div>
          {g.items.map((x) => (
            <div key={x.id} className="food-shop-row">
              <span className="food-shop-name">{x.name}{x.gluten && <i className="fa-solid fa-wheat-awn-circle-exclamation warn" title="Проверить «bez glutena»" />}<small className="dim"> {x.sr}</small></span>
              <span className="dim">{x.packs > 1 ? `${x.packs} × ` : ''}{fmtQty(x.pack, x.unit)}</span>
              <button type="button" className="chip as-btn" onClick={() => setPriceOf(x)}>{din(x.cost)}</button>
            </div>
          ))}
        </div>
      ))}
      {list.check.length > 0 && <p className="hint">Проверь дома: {list.check.map((x) => x.name.toLowerCase()).join(', ')}.</p>}
      <p className="hint">Цены ориентировочные (Maxi, Lidl, Idea). Нажми на цену, чтобы поправить — запомнится для следующих списков.</p>

      {!sh && list.items.length > 0 && (
        <div className="card">
          <div className="field">
            <label>Кто идёт за покупками</label>
            <div className="chips">
              {ALLOWED_EMAILS.map((e) => <button key={e} type="button" className={`chip pick ${assignee === e ? 'on' : ''}`} onClick={() => setAssignee(e)}><Avatar email={e} /> {USERS[e].name}</button>)}
            </div>
          </div>
          <button className="btn btn-accent btn-block" disabled={busy} onClick={create}><i className="fa-solid fa-list-check" /> Создать задачу с чеклистом</button>
          <p className="hint">Задача «Покупки» даст {FOOD_REWARD.shopping} монет тому, кто её закроет, и ещё {FOOD_REWARD.inBudget}, если уложиться в бюджет.</p>
        </div>
      )}
      {sh && (
        <div className="card">
          {sh.boughtAt
            ? <p style={{ margin: 0 }}><i className="fa-solid fa-check" /> Куплено: {din(sh.spent)} · <Avatar email={sh.boughtBy} /> {sh.spent > 0 && sh.spent <= budget ? `в бюджете, +${FOOD_REWARD.inBudget}` : ''}</p>
            : <>
              <p className="hint" style={{ marginTop: 0 }}>Задача на покупки создана ({din(sh.total)}).</p>
              {changed && <button className="btn btn-block mb" onClick={() => refreshShoppingTask({ ...plan, week }, list).then(() => toast('Чеклист обновлён')).catch(reportError)}><i className="fa-solid fa-rotate" /> Блюда поменялись — обновить чеклист</button>}
              <button className="btn btn-accent btn-block" onClick={() => setBought(true)}><i className="fa-solid fa-bag-shopping" /> Купили</button>
            </>}
        </div>
      )}
      {bought && <BoughtSheet ctx={ctx} onClose={() => setBought(false)} />}
      {priceOf && <PriceSheet item={priceOf} base={PRODUCTS.find((x) => x.id === priceOf.id)} onClose={() => setPriceOf(null)} />}
    </div>
  );
}

function BoughtSheet({ ctx, onClose }) {
  const { plan, pantry, me, wallets, week } = ctx;
  const [sum, setSum] = useState(String(plan.shopping?.total || ''));
  const active = wallets.filter((w) => !w.archived && !w.ownerUid);
  const [walletId, setWalletId] = useState(active.find((w) => w.id === 'card')?.id || active[0]?.id || null);
  const [busy, setBusy] = useState(false);
  const known = { wallets: new Set(wallets.map((w) => w.id)), projects: new Set() };
  const go = () => {
    setBusy(true);
    const spent = parseMoney(sum) || 0;
    markBought({ plan: { ...plan, week }, pantry, spent, walletId, uid: me.uid, known })
      .then(() => { toast(spent && spent <= foodBudget(plan) ? `Уложились в бюджет: +${FOOD_REWARD.inBudget}` : 'Продукты в холодильнике'); onClose(); })
      .catch((e) => { setBusy(false); reportError(e); });
  };
  return (
    <Sheet title="Купили" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" disabled={busy} onClick={go}>Сохранить</button></>}>
      <div className="field"><label>Сколько потратили, дин</label><input className="input" inputMode="decimal" value={sum} onChange={(e) => setSum(e.target.value)} autoFocus /></div>
      <div className="field">
        <label>С какого кошелька</label>
        <div className="chips">{active.map((w) => <button key={w.id} type="button" className={`chip pick ${walletId === w.id ? 'on' : ''}`} onClick={() => setWalletId(w.id)}><i className={w.icon} /> {w.name}</button>)}</div>
      </div>
      <p className="hint">Появится расход в категории «{FOOD_CAT}», а всё из списка ляжет в холодильник. Пустая сумма — только холодильник (если расход уже внесён чеком). Задачу закрой как обычно — за неё {FOOD_REWARD.shopping} монет.</p>
    </Sheet>
  );
}

function PriceSheet({ item, base, onClose }) {
  const [v, setV] = useState(String(item.price));
  const save = () => { const n = parseMoney(v); if (n > 0) setPrice(item.id, n).catch(reportError); onClose(); };
  return (
    <Sheet title={item.name} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" onClick={save}>Сохранить</button></>}>
      <div className="field"><label>Цена за упаковку {fmtQty(item.pack, item.unit)}, дин</label><input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></div>
      {base && base.price !== item.price && (
        <button className="btn btn-ghost" onClick={() => { setPrice(item.id, 0).catch(reportError); onClose(); }}>Вернуть исходную ({din(base.price)})</button>
      )}
      <p className="hint">На полке ищи «{item.sr}».</p>
    </Sheet>
  );
}


/* Закрыли задачу «Покупки» где угодно в приложении: отмеченное уже в холодильнике,
   здесь — спросить, сколько потратили (по умолчанию — оценка отмеченного). */
export function ShoppingDoneHost() {
  const [res, setRes] = useState(null);
  const [sum, setSum] = useState('');
  const [wallets, setWallets] = useState([]);
  const [walletId, setWalletId] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => onShoppingDone((r) => { setRes(r); setSum(r.estimate ? String(r.estimate) : ''); setBusy(false); }), []);
  useEffect(() => (res ? subscribeWallets(setWallets) : undefined), [res]);
  const active = wallets.filter((w) => !w.archived && !w.ownerUid);
  useEffect(() => {
    if (!walletId && active.length) setWalletId(active.find((w) => w.id === 'card')?.id || active[0].id);
  }, [active.length, walletId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!res) return null;
  const close = () => setRes(null);
  const budget = foodBudget(res.plan);
  const go = () => {
    const spent = parseMoney(sum) || 0;
    if (!spent) { close(); return; }
    setBusy(true);
    const known = { wallets: new Set(wallets.map((w) => w.id)), projects: new Set() };
    setShoppingSpent({ res, spent, walletId, known })
      .then(() => { toast(spent <= budget ? `Расход внесён · в бюджете, +${FOOD_REWARD.inBudget}` : 'Расход внесён'); close(); })
      .catch((e) => { setBusy(false); reportError(e); });
  };
  return (
    <Sheet title="Покупки — в холодильнике" onClose={close}
      footer={<><button className="btn" onClick={close}>Без расхода</button><button className="btn btn-accent" disabled={busy} onClick={go}>Внести расход</button></>}>
      {res.items.length
        ? <p className="hint" style={{ marginTop: 0 }}>Добавлено в холодильник: {res.items.map((x) => x.name.toLowerCase()).join(', ')}.</p>
        : <p className="hint" style={{ marginTop: 0 }}>В чеклисте ничего не отмечено — в холодильник ничего не добавилось.</p>}
      <div className="field">
        <label>Сколько потратили, дин{res.estimate ? ` (по ценам ≈ ${din(res.estimate)})` : ''}</label>
        <input className="input" inputMode="decimal" value={sum} onChange={(e) => setSum(e.target.value)} autoFocus />
      </div>
      {active.length > 0 && (
        <div className="field">
          <label>С какого кошелька</label>
          <div className="chips">{active.map((w) => <button key={w.id} type="button" className={`chip pick ${walletId === w.id ? 'on' : ''}`} onClick={() => setWalletId(w.id)}><i className={w.icon} /> {w.name}</button>)}</div>
        </div>
      )}
      <p className="hint">Расход ляжет в категорию «{FOOD_CAT}». Уложитесь в {din(budget)} — +{FOOD_REWARD.inBudget} монеты. Если расход уже внесён чеком — жми «Без расхода».</p>
    </Sheet>
  );
}
