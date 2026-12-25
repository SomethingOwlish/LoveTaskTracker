// Дополнения бюджета: регулярные платежи, лимиты категорий, график по месяцам.
import { useEffect, useMemo, useState } from 'react';
import { Sheet, Seg } from './Sheet';
import { reportError, toast } from '../lib/toast';
import {
  saveRecurring, deleteRecurring, deleteTx, subscribeTxRange, totals, catIcon, lastPeriods, inPeriod,
  INCOME_CATS, POCKET_CATS, expenseCats, importPlan, EXPENSE_CATS,
} from '../lib/budget';
import { CURRENCIES, CURRENCY_CODES, fmtCur, curOf } from '../lib/currency';
import {
  PLAN_CATS, PLAN_LIMITS, PLAN_RECURRING, PLAN_ONE_OFF, defaultWallet, planTemplate, planSettingsPatch,
} from '../lib/budgetPlan';
import { parseMoney, dayKey, fromDayKey, fmtDate } from '../lib/util';

const EVERY = { month: 'каждый месяц', week: 'каждую неделю' };

/* ---------- Регулярные платежи ---------- */
export function RecurringList({ ctx }) {
  const [edit, setEdit] = useState(null); // null | 'new' | rec
  const list = ctx.recurring || [];
  return (
    <>
      <div className="row" style={{ alignItems: 'center' }}>
        <div className="section-title" style={{ margin: '22px 0 10px' }}>Регулярные</div>
        <button className="btn btn-sm" style={{ flex: 'none' }} onClick={() => setEdit('new')}><i className="fa-solid fa-plus" /> Добавить</button>
      </div>
      {list.length === 0 && <p className="hint">Квартплата, подписки, карманные — заведи один раз, и они сами будут вставать в план.</p>}
      {!list.some((r) => r.id.startsWith('plan_')) && (
        <button className="btn btn-sm btn-block" style={{ marginBottom: 10 }} onClick={ctx.openImport}><i className="fa-solid fa-file-import" /> Загрузить план из прежнего приложения</button>
      )}
      {list.map((r) => {
        const t = r.template || {};
        const w = ctx.wallets.find((x) => x.id === t.walletId);
        const cur = t.currency || ctx.base;
        return (
          <button key={r.id} type="button" className={`tx-row rec-row ${r.active ? '' : 'off'}`} onClick={() => setEdit(r)}>
            <span className={`tx-ico ${t.type}`}><i className={catIcon(t.category, t.type)} /></span>
            <span className="tx-main">
              <span className="tx-title">{t.note || t.category}</span>
              <span className="tx-sub">{EVERY[r.every]}{r.every === 'month' ? `, ${r.day}-го` : ''} · {w?.name || 'вне кошельков'}{t.type === 'transfer' ? ` → ${ctx.wallets.find((x) => x.id === t.toWalletId)?.name || '?'}` : ''} · след. {fmtDate(fromDayKey(r.nextDate))}{r.active ? '' : ' · на паузе'}</span>
            </span>
            <span className="tx-right"><span className={`money ${t.type === 'income' ? 'pos' : t.type === 'transfer' ? '' : 'neg'}`}>{fmtCur(t.amount, cur)}</span></span>
          </button>
        );
      })}
      {edit && <RecurringSheet ctx={ctx} rec={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function RecurringSheet({ ctx, rec, onClose }) {
  const t = rec?.template || {};
  const [type, setType] = useState(t.type || 'expense');
  const [note, setNote] = useState(t.note || '');
  const [amount, setAmount] = useState(t.amount != null ? String(t.amount) : '');
  const [fee, setFee] = useState(t.fee ? String(t.fee) : '');
  const [walletId, setWalletId] = useState(t.walletId !== undefined ? t.walletId : (ctx.activeWallets[0]?.id || null));
  const [toWalletId, setToWalletId] = useState(t.toWalletId || ctx.activeWallets.find((w) => w.id === 'savings')?.id || null);
  const [category, setCategory] = useState(t.category || '');
  const [every, setEvery] = useState(rec?.every || 'month');
  const [start, setStart] = useState(rec?.nextDate || dayKey());
  const [active, setActive] = useState(rec ? rec.active !== false : true);
  const cats = type === 'income' ? INCOME_CATS : expenseCats();
  // без кошелька — валюта шаблона (например подписка в евро), иначе основная
  const cur = walletId ? ctx.walletCur(walletId) : (t.walletId === null && t.currency) || ctx.base;
  const sum = parseMoney(amount);
  const ok = Number.isFinite(sum) && sum > 0 && (type !== 'transfer' || (walletId && toWalletId && walletId !== toWalletId));

  const save = () => {
    if (!ok) return;
    const template = {
      type, note: note.trim(), amount: sum, currency: cur, walletId: walletId || null,
      category: type === 'transfer' ? 'Перевод' : category || cats[cats.length - 1].id,
      fee: parseMoney(fee) || 0, feeCategory: type === 'income' ? 'Налоги' : 'Комиссии',
    };
    if (type === 'transfer') template.toWalletId = toWalletId;
    // зарплата Совы с галочкой «новый месяц» остаётся такой и после правки
    if (type === 'income' && t.salary) template.salary = true;
    // сумма та же, что пересчитали при импорте, — сохраняем исходную валюту
    if (t.origCurrency && t.currency === cur && Math.abs(sum - t.amount) < 0.005) {
      Object.assign(template, { origCurrency: t.origCurrency, origAmount: t.origAmount, rate: t.rate });
    }
    const day = Number(start.split('-')[2]);
    saveRecurring(rec?.id, { template, every, day, nextDate: start, active }).catch((e) => reportError(e));
    onClose();
  };

  const remove = () => {
    if (!confirm('Удалить регулярный платёж? Будущие запланированные по нему тоже уберутся.')) return;
    ctx.txs.filter((x) => x.planned && x.recurringId === rec.id).forEach((x) => deleteTx(x, ctx.known).catch(() => {}));
    deleteRecurring(rec.id).catch((e) => reportError(e));
    onClose();
  };

  return (
    <Sheet title={rec ? 'Регулярный платёж' : 'Новый регулярный'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" disabled={!ok} onClick={save}>Сохранить</button></>}>
      <Seg value={type} onChange={(v) => { setType(v); setCategory(''); }} options={[['expense', 'Расход'], ['income', 'Доход'], ['transfer', 'Перевод']]} className="mb" />
      <div className="field"><label>Название</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Квартплата" /></div>
      <div className="row">
        <div className="field"><label>Сумма, {CURRENCIES[cur].symbol}</label><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="field"><label>{type === 'income' ? 'Налог' : 'Комиссия'}</label><input className="input" inputMode="decimal" value={fee} placeholder="0" onChange={(e) => setFee(e.target.value)} /></div>
      </div>
      <div className="field">
        <label>Кошелёк</label>
        <div className="chips">
          {ctx.activeWallets.map((w) => (
            <button key={w.id} type="button" className={`chip pick ${walletId === w.id ? 'on' : ''}`} onClick={() => setWalletId(w.id)}><i className={w.icon} /> {w.name}</button>
          ))}
        </div>
      </div>
      {type === 'transfer' ? (
        <div className="field">
          <label>Куда</label>
          <div className="chips">
            {ctx.activeWallets.filter((w) => w.id !== walletId).map((w) => (
              <button key={w.id} type="button" className={`chip pick ${toWalletId === w.id ? 'on' : ''}`} onClick={() => setToWalletId(w.id)}><i className={w.icon} /> {w.name}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="field">
          <label>Категория</label>
          <div className="chips">
            {cats.map((c) => (
              <button key={c.id} type="button" className={`chip pick ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><i className={c.icon} /> {c.id}</button>
            ))}
          </div>
        </div>
      )}
      <div className="row">
        <div className="field"><label>Как часто</label><Seg value={every} onChange={setEvery} options={[['month', 'Месяц'], ['week', 'Неделя']]} /></div>
        <div className="field"><label>Ближайший раз</label><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value || dayKey())} /></div>
      </div>
      <p className="hint">Платёж будет сам вставать в «План» примерно за месяц. Когда реально заплатишь — жми «Провести».</p>
      {rec && (
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" onClick={() => setActive((v) => !v)}>{active ? 'Поставить на паузу' : 'Возобновить'}</button>
          <button className="btn btn-ghost" style={{ color: 'var(--bad-text)' }} onClick={remove}>Удалить</button>
        </div>
      )}
    </Sheet>
  );
}

/* ---------- Лимиты, свои категории и основная валюта ---------- */
const CUSTOM_ICONS = [
  'fa-solid fa-tag', 'fa-solid fa-paw', 'fa-solid fa-kit-medical', 'fa-solid fa-puzzle-piece', 'fa-solid fa-hand-sparkles',
  'fa-solid fa-user', 'fa-solid fa-repeat', 'fa-solid fa-building', 'fa-solid fa-broom', 'fa-solid fa-hand-holding-heart',
  'fa-solid fa-gamepad', 'fa-solid fa-plane', 'fa-solid fa-book', 'fa-solid fa-baby',
];

export function LimitsSheet({ ctx, onClose, save, cats }) {
  const [base, setBase] = useState(ctx.settings.baseCurrency || ctx.base);
  const [vals, setVals] = useState(() => {
    const v = {};
    Object.entries(ctx.settings.limits || {}).forEach(([k, x]) => { v[k] = String(x); });
    return v;
  });
  const [curs, setCurs] = useState(() => ({ ...(ctx.settings.limitCur || {}) }));
  const [custom, setCustom] = useState(() => ctx.settings.customCats || []);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState(CUSTOM_ICONS[0]);
  const pockets = Object.values(POCKET_CATS);
  const builtIn = cats.filter((c) => EXPENSE_CATS.some((x) => x.id === c.id)).map((c) => c.id);
  const ordered = [...pockets, ...builtIn.filter((c) => !pockets.includes(c)), ...custom.map((c) => c.id).filter((c) => !builtIn.includes(c))];
  const iconOf = (c) => custom.find((x) => x.id === c)?.icon || catIcon(c, 'expense');

  const addCat = () => {
    const name = newName.trim();
    if (!name || ordered.includes(name)) return;
    setCustom((p) => [...p, { id: name, icon: newIcon }]);
    setNewName('');
  };
  const removeCat = (id) => {
    setCustom((p) => p.filter((c) => c.id !== id));
    setVals((p) => { const n = { ...p }; delete n[id]; return n; });
  };

  const submit = () => {
    const limits = {};
    const limitCur = {};
    Object.entries(vals).forEach(([k, v]) => {
      const n = parseMoney(v);
      if (!Number.isFinite(n) || n <= 0) return;
      limits[k] = n;
      if (curs[k] && curs[k] !== base) limitCur[k] = curs[k];
    });
    save({ baseCurrency: base, limits, limitCur, customCats: custom }).catch((e) => reportError(e));
    onClose();
  };

  return (
    <Sheet title="Лимиты и категории" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" onClick={submit}>Сохранить</button></>}>
      <button className="btn btn-block mb" onClick={() => { onClose(); ctx.openImport(); }}><i className="fa-solid fa-file-import" /> Загрузить план из прежнего приложения</button>
      <div className="field">
        <label>Основная валюта сводок</label>
        <Seg value={base} onChange={setBase} options={CURRENCY_CODES.map((c) => [c, `${CURRENCIES[c].symbol} ${c}`])} />
        <div className="hint">В ней считаются «Всего», «Пришло/Ушло», лимиты и графики. Кошельки остаются в своих валютах.</div>
      </div>
      <div className="section-title">Лимит на бюджетный месяц</div>
      <p className="hint" style={{ marginTop: -4 }}>Лимит повторяется каждый месяц сам. Валюту можно выбрать для каждой категории, в сводке он пересчитается по курсу.</p>
      {ordered.map((c) => (
        <div key={c} className="limit-row">
          <span className="cat-name"><i className={iconOf(c)} /> {c}</span>
          <input className="input" inputMode="decimal" placeholder="без лимита" value={vals[c] || ''} onChange={(e) => setVals((p) => ({ ...p, [c]: e.target.value }))} />
          <select className="input" aria-label="Валюта лимита" value={curs[c] || base} onChange={(e) => setCurs((p) => ({ ...p, [c]: e.target.value }))}>
            {CURRENCY_CODES.map((x) => <option key={x} value={x}>{CURRENCIES[x].symbol}</option>)}
          </select>
          {custom.some((x) => x.id === c)
            ? <button type="button" className="btn btn-ghost icon-btn" aria-label={`Убрать категорию ${c}`} onClick={() => removeCat(c)}>×</button>
            : <span />}
        </div>
      ))}
      <div className="section-title">Своя категория</div>
      <div className="row">
        <input className="input" value={newName} placeholder="Например, Ноготочки" onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addCat(); }} />
        <button type="button" className="btn" style={{ flex: 'none' }} disabled={!newName.trim()} onClick={addCat}>Добавить</button>
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        {CUSTOM_ICONS.map((ic) => (
          <button key={ic} type="button" className={`icon-pick ${newIcon === ic ? 'on' : ''}`} aria-label="Иконка" onClick={() => setNewIcon(ic)}><i className={ic} /></button>
        ))}
      </div>
      <p className="hint">Убранная категория пропадает из списков, но старые операции в ней остаются.</p>
    </Sheet>
  );
}

/* ---------- Загрузить план из прежнего приложения ---------- */
const firstOfNextMonth = () => { const d = new Date(); return dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 1)); };

export function ImportPlanSheet({ ctx, onClose }) {
  const { wallets, base, fx } = ctx;
  const has = new Set((ctx.recurring || []).map((r) => r.id));
  const hasSavings = ctx.activeWallets.some((w) => w.id === 'savings');
  const [start, setStart] = useState(firstOfNextMonth);
  const [pick, setPick] = useState(() => Object.fromEntries(
    [...PLAN_RECURRING, ...PLAN_ONE_OFF].map((x) => [x.key, defaultWallet(x.currency, wallets, base)]),
  ));
  const [extra, setExtra] = useState(String(PLAN_ONE_OFF[0].amount));
  const [busy, setBusy] = useState(false);
  const recItems = PLAN_RECURRING.filter((x) => !has.has(`plan_${x.key}`) && (x.type !== 'transfer' || hasSavings));
  const skipped = PLAN_RECURRING.filter((x) => !recItems.includes(x));
  const extraSum = parseMoney(extra);

  const walletSelect = (key, cur) => (
    <select className="input" aria-label="Кошелёк" value={pick[key] || ''} onChange={(e) => setPick((p) => ({ ...p, [key]: e.target.value || null }))}>
      {ctx.activeWallets.filter((w) => w.id !== 'savings').map((w) => (
        <option key={w.id} value={w.id}>{w.name}{(w.currency || base) !== cur ? ` (${CURRENCIES[w.currency || base]?.symbol || w.currency}, по курсу)` : ''}</option>
      ))}
      <option value="">вне кошельков</option>
    </select>
  );

  const run = async () => {
    setBusy(true);
    try {
      const rec = recItems.map((x) => ({ key: x.key, nextDate: start, template: planTemplate(x, pick[x.key], wallets, base, fx) }));
      const oneOff = Number.isFinite(extraSum) && extraSum > 0
        ? PLAN_ONE_OFF.map((x) => ({ key: x.key, tx: { ...planTemplate({ ...x, amount: extraSum }, pick[x.key], wallets, base, fx), date: new Date() } }))
        : [];
      const n = await importPlan({ settingsPatch: planSettingsPatch(ctx.settings, ctx.settings.baseCurrency || base), rec, oneOff, authorUid: ctx.me.uid });
      toast(`План загружен: лимиты и категории обновлены, новых записей — ${n}`);
      onClose();
    } catch (e) {
      reportError(e);
      setBusy(false);
    }
  };

  return (
    <Sheet title="Загрузить план" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Отмена</button><button className="btn btn-accent" disabled={busy} onClick={run}>{busy ? 'Загружаю…' : 'Загрузить'}</button></>}>
      <p className="hint" style={{ marginTop: 0 }}>Всё ниже потом правится: лимиты — в «Лимитах», платежи — в «Плане → Регулярные». Повторное нажатие ничего не задвоит.</p>

      <div className="section-title">Лимиты на каждый месяц</div>
      {PLAN_LIMITS.map((l) => (
        <div key={l.cat} className="import-row">
          <span className="cat-name"><i className={PLAN_CATS.find((c) => c.id === l.cat)?.icon || catIcon(l.cat, 'expense')} /> {l.cat}</span>
          <span className="money">{fmtCur(l.amount, l.currency)}</span>
        </div>
      ))}
      <p className="hint">Свои категории: {PLAN_CATS.map((c) => c.id).join(', ')}.</p>

      <div className="section-title">Регулярные платежи</div>
      <div className="field"><label>Первый раз</label><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value || firstOfNextMonth())} /></div>
      {recItems.map((x) => (
        <div key={x.key} className="import-row wide">
          <span className="cat-name"><i className={x.type === 'transfer' ? 'fa-solid fa-right-left' : catIcon(x.category, x.type)} /> {x.note}{x.salary ? ' · новый месяц' : ''}</span>
          <span className={`money ${x.type === 'income' ? 'pos' : x.type === 'expense' ? 'neg' : ''}`}>{fmtCur(x.amount, x.currency)}</span>
          {walletSelect(x.key, x.currency)}
        </div>
      ))}
      {skipped.length > 0 && (
        <p className="hint">Пропущу: {skipped.map((x) => (x.type === 'transfer' && !hasSavings ? `${x.note} (нет кошелька «Отложено»)` : `${x.note} (уже есть)`)).join(', ')}.</p>
      )}
      <p className="hint">Даты платежей поставлены на одно число. Настоящие дни, особенно зарплаты, поправь в «Регулярных».</p>

      <div className="section-title">Разово в этом месяце</div>
      {PLAN_ONE_OFF.map((x) => (
        <div key={x.key} className="import-row wide">
          <span className="cat-name"><i className={catIcon(x.category, 'expense')} /> {x.note}</span>
          <input className="input" inputMode="decimal" aria-label="Сумма доплаты" value={extra} onChange={(e) => setExtra(e.target.value)} />
          {walletSelect(x.key, x.currency)}
        </div>
      ))}
      <p className="hint">Сумма доплаты пока примерная: встанет в «План», и её можно исправить или провести другой суммой. Пусто — не создавать.</p>
    </Sheet>
  );
}

/* ---------- График по месяцам ---------- */
// Последние 6 бюджетных месяцев (от зарплаты до зарплаты; до первой — календарные)
export function MonthsChart({ ctx }) {
  const startsKey = (ctx.starts || []).map((d) => d.getTime()).join(',');
  const periods = useMemo(() => lastPeriods(6, ctx.starts || []), [startsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [list, setList] = useState(null);
  // полгода операций читаем только по явной кнопке
  const fromMs = periods[0].from.getTime();
  useEffect(() => subscribeTxRange(new Date(fromMs), null, setList), [fromMs]);
  if (!list) return <p className="hint"><i className="fa-solid fa-spinner fa-spin" /> Загружаю…</p>;
  const label = (p) => (p.salary ? fmtDate(p.from).replace(/ (\S{3})\S*$/, ' $1') : p.from.toLocaleDateString('ru-RU', { month: 'short' }).replace('.', ''));
  const rows = periods.map((p) => ({
    m: p.from, title: label(p),
    ...totals(list.filter((t) => !t.planned && inPeriod(t, p)), ctx.base, ctx.fx),
  }));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.expense)));
  return (
    <div className="months-chart">
      {rows.map((r) => (
        <div key={r.m.toISOString()} className="mc-col" title={`с ${fmtDate(r.m)}: +${fmtCur(r.income, ctx.base)} / −${fmtCur(r.expense, ctx.base)}`}>
          <div className="mc-bars">
            <span className="mc-bar inc" style={{ height: `${(r.income / max) * 100}%` }} />
            <span className="mc-bar exp" style={{ height: `${(r.expense / max) * 100}%` }} />
          </div>
          <div className="mc-label">{r.title}</div>
          <div className="mc-net">{r.income - r.expense >= 0 ? '+' : '−'}{fmtShort(Math.abs(r.income - r.expense))}</div>
        </div>
      ))}
      <div className="mc-legend"><span className="mc-dot inc" /> пришло <span className="mc-dot exp" /> ушло · в {CURRENCIES[ctx.base].symbol}</div>
    </div>
  );
}

function fmtShort(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + 'м';
  if (n >= 1e3) return Math.round(n / 1e3) + 'к';
  return String(Math.round(n));
}

export { curOf };
