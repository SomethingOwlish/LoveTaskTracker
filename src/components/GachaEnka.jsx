// Билды из Enka.Network: выбор аккаунтов, импорт в «Развитие» и карточка билда.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet, Seg, loadPref, savePref } from './Sheet';
import { toast, toastError, reportError } from '../lib/toast';
import { GAMES } from '../lib/gacha';
import { elementOf } from '../lib/gachaCatalog';
import { useCatalog } from './GachaChars';
import { gameOfHoyo, listBuilds, parseBuild, mergeBuilds, loadEnkaDict, profileUrl } from '../lib/enka';
import { subscribeEnkaLinks, saveEnkaLinks, fetchEnkaHoyos, fetchEnkaBuilds, fetchImageBlob } from '../lib/gachaDb';
import { ENKA_OWNERS } from '../config';

const ownerKey = (user, hash) => `${user}:${hash}`;
const SKIP = 'skip';

/* =================== Импорт =================== */

export function EnkaSheet({ me, users, game, roster, save, onClose }) {
  const G = GAMES[game];
  const [links, setLinks] = useState(null);
  useEffect(() => subscribeEnkaLinks(setLinks), []);
  // свой ник из config.js — открываем сразу его
  const myNick = Object.keys(ENKA_OWNERS).find((n) => ENKA_OWNERS[n] === me.uid) || '';
  const [profile, setProfileState] = useState(() => loadPref('enkaProfile', myNick));
  const setProfile = (p) => { setProfileState(p); savePref('enkaProfile', p); };
  const [nick, setNick] = useState('');
  const [hoyos, setHoyos] = useState(null); // null — грузим, [] — пусто
  const [err, setErr] = useState('');
  const [loaded, setLoaded] = useState(null); // { hash, name, list: [{ avatarId, options }] }
  const [busy, setBusy] = useState(false);

  // профили из config.js всегда в списке и не удаляются
  const fixed = Object.keys(ENKA_OWNERS);
  const saved = links?.profiles || [];
  const profiles = [...fixed, ...saved.filter((p) => !fixed.includes(p))];
  const owners = links?.owners || {};
  const current = profiles.includes(profile) ? profile : profiles[0] || '';
  // чей аккаунт: явная отметка, иначе — хозяин профиля из config.js
  const ownerOf = (hash) => owners[ownerKey(current, hash)] || ENKA_OWNERS[current] || '';
  const nameOf = (uid) => users.find((u) => u.uid === uid)?.name || '';

  useEffect(() => {
    if (!current) { setHoyos([]); return undefined; }
    let live = true;
    setHoyos(null); setErr(''); setLoaded(null);
    fetchEnkaHoyos(current).then((h) => { if (live) setHoyos(h); }, (e) => { if (live) { setErr(e.message); setHoyos([]); } });
    return () => { live = false; };
  }, [current]);

  const addProfile = async () => {
    const n = nick.trim().replace(/^https?:\/\/enka\.network\/u\//, '').replace(/\/.*$/, '');
    if (!/^[\w.-]{1,40}$/.test(n)) { toastError('Ник Enka — латиница, цифры, точка, дефис'); return; }
    try {
      await fetchEnkaHoyos(n); // проверим, что профиль есть
      await saveEnkaLinks({ profiles: [...saved.filter((p) => p !== n), n], owners });
      setProfile(n); setNick('');
    } catch (e) { toastError(e.message); }
  };
  const removeProfile = (p) => {
    if (!confirm(`Убрать профиль ${p} из списка? Уже загруженные билды останутся.`)) return;
    const rest = Object.fromEntries(Object.entries(owners).filter(([k]) => !k.startsWith(p + ':')));
    saveEnkaLinks({ profiles: saved.filter((x) => x !== p), owners: rest }).catch(reportError);
  };
  const setOwner = (hash, v) => saveEnkaLinks({ profiles: saved, owners: { ...owners, [ownerKey(current, hash)]: v } }).catch(reportError);

  const mineHere = (hoyos || []).filter((h) => gameOfHoyo(h.type) === game && ownerOf(h.hash) === me.uid);

  const load = async (h) => {
    setBusy(true);
    try {
      const raw = await fetchEnkaBuilds(current, h.hash);
      setLoaded({ hash: h.hash, name: h.name, list: listBuilds(raw) });
    } catch (e) { toastError(e.message); } finally { setBusy(false); }
  };

  if (loaded) {
    return <BuildPicker game={game} roster={roster} save={save} loaded={loaded} onBack={() => setLoaded(null)} onClose={onClose} />;
  }

  return (
    <Sheet title="Билды из Enka" onClose={onClose}>
      <p className="hint">Берём сохранённые билды и витрину из профиля <b>Enka.Network</b>. Аккаунт там должен быть подтверждён и открыт. Обновятся только текущие значения: цели, материалы и заметки останутся.</p>
      {links === null && <div className="empty"><i className="fa-solid fa-spinner fa-spin" /></div>}
      {links && (
        <>
          <div className="section-title">Профиль Enka</div>
          {profiles.length > 0 && (
            <div className="chips mb">
              {profiles.map((p) => (
                <span key={p} className={`chip pick ${p === current ? 'on' : ''}`} onClick={() => setProfile(p)} role="button" tabIndex={0}>
                  {p}{ENKA_OWNERS[p] ? ` · ${nameOf(ENKA_OWNERS[p])}` : ''}
                  {ENKA_OWNERS[p]
                    ? <i className="fa-solid fa-link ek-x lock" title="Привязан в настройках приложения" />
                    : <button className="ek-x" onClick={(e) => { e.stopPropagation(); removeProfile(p); }} aria-label={`Убрать ${p}`}>×</button>}
                </span>
              ))}
            </div>
          )}
          <div className="row mb">
            <input className="input" value={nick} onChange={(e) => setNick(e.target.value)} placeholder={profiles.length ? 'Ещё профиль: ник на Enka' : 'Ник на Enka, например SomeOwl'}
              autoCapitalize="off" autoCorrect="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Enter') addProfile(); }} />
            <button className="btn" onClick={addProfile} disabled={!nick.trim()}>Добавить</button>
          </div>

          {current && (
            <>
              <div className="section-title">Аккаунты · чьи они</div>
              {hoyos === null && <div className="empty"><i className="fa-solid fa-spinner fa-spin" /></div>}
              {err && <p className="hint bad">{err}</p>}
              {hoyos && !hoyos.length && !err && <p className="hint">В профиле нет открытых подтверждённых аккаунтов. Проверь на <a href={profileUrl(current)} target="_blank" rel="noreferrer">enka.network</a>, что аккаунт подтверждён и не скрыт.</p>}
              <div className="ek-accs">
                {(hoyos || []).map((h) => {
                  const g = gameOfHoyo(h.type);
                  const v = ownerOf(h.hash);
                  return (
                    <div key={h.hash} className={`ek-acc ${g ? '' : 'off'}`}>
                      <div className="ek-acc-head">
                        <i className={g ? GAMES[g].icon : 'fa-solid fa-gamepad'} />
                        <b>{g ? GAMES[g].short : 'Другая игра'}</b>
                        <span>{h.name || 'Без имени'}</span>
                        <span className="hint">{[h.uid && `UID ${h.uid}`, h.region].filter(Boolean).join(' · ')}</span>
                      </div>
                      {g ? (
                        <Seg className="seg-sm" value={v} onChange={(x) => setOwner(h.hash, x)}
                          options={[...users.map((u) => [u.uid, u.name]), [SKIP, 'Не тащить']]} />
                      ) : <p className="hint">Эта игра пока не поддерживается.</p>}
                    </div>
                  );
                })}
              </div>

              {hoyos && hoyos.length > 0 && (
                <>
                  <div className="section-title">Загрузить в {G.short}</div>
                  {!mineHere.length && <p className="hint">Отметь выше, какой аккаунт {G.short} твой — и его билды можно будет загрузить.</p>}
                  {mineHere.map((h) => (
                    <button key={h.hash} className="btn btn-accent btn-block mb" disabled={busy} onClick={() => load(h)}>
                      {busy ? <i className="fa-solid fa-spinner fa-spin" /> : <i className="fa-solid fa-cloud-arrow-down" />} Билды «{h.name || h.hash}»
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

// Список персонажей аккаунта: галочки и какой билд считать текущим.
function BuildPicker({ game, roster, save, loaded, onBack, onClose }) {
  const catalog = useCatalog(game, roster);
  const [dict, setDict] = useState(null);
  useEffect(() => { loadEnkaDict().then(setDict, reportError); }, []);
  const [pick, setPick] = useState(() => Object.fromEntries(loaded.list.map((x) => [x.avatarId, x.options[0].id])));
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => {
    if (!dict || !catalog) return null;
    return loaded.list.map((x) => {
      const opt = x.options.find((o) => o.id === pick[x.avatarId]) || x.options[0];
      return { x, opt, p: opt && parseBuild(game, x.avatarId, opt.data, dict, catalog) };
    }).sort((a, b) => b.p.plan.level - a.p.plan.level || a.p.name.localeCompare(b.p.name, 'ru'));
  }, [dict, catalog, loaded, pick, game]);

  const chosen = (rows || []).filter((r) => pick[r.x.avatarId] !== '');
  const write = async () => {
    setSaving(true);
    try {
      const parsed = chosen.map(({ p, opt }) => ({ ...p, hash: loaded.hash, build: { id: opt.id, name: opt.name, live: opt.live } }));
      const r = mergeBuilds(game, roster, parsed);
      await save({ chars: r.chars, owned: r.owned });
      toast([r.added.length && `добавила ${r.added.length}`, r.updated.length && `обновила ${r.updated.length}`].filter(Boolean).join(', ') || 'Готово');
      onClose();
    } catch (e) { toastError(e.message || String(e)); } finally { setSaving(false); }
  };
  const G = GAMES[game];
  const allOff = chosen.length === 0;
  return (
    <Sheet title={`Билды: ${loaded.name || 'аккаунт'}`} onClose={onClose}
      footer={<><button className="btn" onClick={onBack}>Назад</button>
        <button className="btn btn-accent" disabled={saving || allOff || !rows} onClick={write}>
          {saving ? <i className="fa-solid fa-spinner fa-spin" /> : `Записать (${chosen.length})`}
        </button></>}>
      {!rows && <div className="empty"><i className="fa-solid fa-spinner fa-spin" /></div>}
      {rows && !rows.length && <div className="empty">В этом аккаунте нет сохранённых билдов. Обнови витрину на enka.network.</div>}
      {rows && rows.length > 0 && (
        <button className="link-btn mb" onClick={() => setPick(Object.fromEntries(loaded.list.map((x) => [x.avatarId, allOff ? x.options[0].id : ''])))}>
          {allOff ? 'Выбрать всех' : 'Снять все галочки'}
        </button>
      )}
      <div className="ek-list">
        {(rows || []).map(({ x, p }) => {
          const on = pick[x.avatarId] !== '';
          const exists = roster.chars.some((c) => c.enka?.key === p.key || (!c.enka && c.name.toLowerCase() === p.name.toLowerCase()));
          return (
            <div key={x.avatarId} className={`ek-row ${on ? '' : 'off'}`}>
              <label className="ek-check">
                <input type="checkbox" checked={on} onChange={(e) => setPick((s) => ({ ...s, [x.avatarId]: e.target.checked ? x.options[0].id : '' }))} />
                {p.card.icon ? <img src={p.card.icon} alt="" loading="lazy" /> : <span className="ek-noimg" />}
                <span className="ek-row-main">
                  <b>{p.name}</b>
                  <span className="hint">ур. {p.plan.level} · {G.cons[0]}{p.plan.cons} · {p.plan.talents.join('/')}{exists ? ' · обновить' : ' · новый'}</span>
                </span>
              </label>
              {on && x.options.length > 1 && (
                <select className="input ek-build" value={pick[x.avatarId]} onChange={(e) => setPick((s) => ({ ...s, [x.avatarId]: e.target.value }))}>
                  {x.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

/* =================== Карточка билда =================== */

// Пробуждение оружия: R1 (Genshin), S1 (HSR), Ф1 (ZZZ, «фаза»), П1 (Endfield)
const REFINE = { genshin: 'R', hsr: 'S', zzz: 'Ф', endfield: 'П' };
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// src: url → url для отрисовки (при сохранении картинкой — data:URL)
export function BuildCard({ name, e, owner, src = (u) => u, cardRef }) {
  const G = GAMES[e.game];
  const [, color] = elementOf(e.game, e.el) || ['', '#9a8f84'];
  const stars = G.ranks?.[e.r] ? `Ранг ${G.ranks[e.r]}` : '★'.repeat(Math.max(0, Math.min(6, e.r || 0)));
  const consLabel = `${G.cons[0]}${e.cons || 0}`;
  return (
    <div className={`ek-card ek-${e.game}`} ref={cardRef} style={{ '--el': color }}>
      {e.art && <img className="ek-art" src={src(e.art)} alt="" />}
      <div className="ek-shade" />
      <div className="ek-top">
        <div className="ek-stars">{stars}</div>
        <h3 className="ek-name">{name}</h3>
        <div className="ek-sub">ур. {e.level} · <b>{consLabel}</b>{e.cv != null ? ` · КЦ ${e.cv}` : ''}</div>
        <div className="ek-talents">
          {(e.talents || []).map((t) => (
            <span key={t.l} className="ek-tal"><small>{t.l}</small><b>{t.lv + (t.b || 0)}</b>{t.b ? <i>+{t.b}</i> : null}</span>
          ))}
        </div>
      </div>

      <div className="ek-body">
        {e.weapon && (
          <div className="ek-weapon">
            {e.weapon.icon && <img src={src(e.weapon.icon)} alt="" />}
            <div>
              <div className="ek-wname">{e.weapon.n}</div>
              <div className="ek-wsub">
                ур. {e.weapon.lv}{e.weapon.ref ? ` · ${REFINE[e.game] || 'П'}${e.weapon.ref}` : ''}
                {(e.weapon.stats || []).map((s) => <span key={s.l}> · {s.l} {s.v}</span>)}
              </div>
            </div>
          </div>
        )}

        {(e.stats || []).length > 0 && (
          <div className="ek-stats">
            {e.stats.map((s) => <div key={s.l}><span>{s.l}</span><b>{s.v}</b></div>)}
          </div>
        )}

        {(e.sets || []).length > 0 && (
          <div className="ek-sets">{e.sets.map((s) => <span key={s.n}>{s.n} <b>×{s.k}</b></span>)}</div>
        )}

        {(e.gear || []).length > 0 && (
          <div className={`ek-gear n${e.gear.length}`}>
            {e.gear.map((g, i) => (
              <div key={i} className={`ek-piece r${g.r}`}>
                <div className="ek-piece-head">
                  {g.icon && <img src={src(g.icon)} alt="" />}
                  {g.main && <div className="ek-main"><small>{g.main.l}</small><b>{g.main.v}</b>{g.lv != null && <i>+{g.lv}</i>}</div>}
                </div>
                {!g.main && g.set && <div className="ek-pset">{g.set}</div>}
                {(g.subs || []).map((s) => (
                  <div key={s.l + s.v} className={`ek-subst ${/^Шанс крита|^Крит/.test(s.l) ? 'crit' : ''}`}><span>{s.l}</span><b>{s.v}</b></div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ek-foot">
        <span>{owner}</span>
        <span>{G.short} · Enka{e.build?.name ? ` · ${e.build.name}` : ''} · {fmtDate(e.at)}</span>
      </div>
    </div>
  );
}

// Картинка → data:URL. Сначала напрямую (у Enka есть CORS), иначе через воркер.
async function toDataUrl(url) {
  let blob;
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error(String(r.status));
    blob = await r.blob();
  } catch { blob = await fetchImageBlob(url); }
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
}
const cardImages = (e) => [e.art, e.weapon?.icon, ...(e.gear || []).map((g) => g.icon)].filter(Boolean);

export function BuildCardSheet({ c, owner, onClose, onEdit }) {
  const ref = useRef(null);
  const [inline, setInline] = useState(null); // { url: dataUrl } — пока сохраняем
  const [busy, setBusy] = useState(false);
  const e = c.enka;

  const shoot = async () => {
    setBusy(true);
    try {
      const urls = [...new Set(cardImages(e))];
      const pairs = await Promise.all(urls.map(async (u) => [u, await toDataUrl(u).catch(() => '')]));
      const map = Object.fromEntries(pairs);
      setInline(map);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await Promise.all([...ref.current.querySelectorAll('img')].map((img) => (img.decode ? img.decode().catch(() => {}) : null)));
      const { toBlob } = await import('html-to-image');
      const blob = await toBlob(ref.current, { pixelRatio: 2, cacheBust: false, skipFonts: false, preferredFontFormat: 'woff2' });
      const file = new File([blob], `${c.name}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: c.name }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Сохранила картинку');
      }
    } catch (err) {
      reportError(err);
      toastError('Не получилось сохранить картинку');
    } finally { setInline(null); setBusy(false); }
  };

  return (
    <Sheet title={c.name} onClose={onClose} className="ek-sheet"
      footer={<>
        {onEdit && <button className="btn" onClick={onEdit}><i className="fa-solid fa-sliders" /> Развитие</button>}
        <button className="btn btn-accent" disabled={busy} onClick={shoot}>
          {busy ? <i className="fa-solid fa-spinner fa-spin" /> : <i className="fa-solid fa-image" />} Сохранить картинкой
        </button>
      </>}>
      <BuildCard name={c.name} e={e} owner={owner} cardRef={ref} src={inline ? (u) => inline[u] || u : undefined} />
    </Sheet>
  );
}
