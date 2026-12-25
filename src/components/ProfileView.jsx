import { Suspense, lazy, useState } from 'react';
import { Avatar } from './Avatar';
import { startOfToday, startOfWeek, toDate, isActive, isClosed, projectsOf } from '../lib/util';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { PushSettings } from './PushSettings';
import { StepsSettings } from './StepsSettings';

// Команда в игре — грузится только когда смотрят чужой профиль.
const GameTeamCard = lazy(() => import('./GameView').then((m) => ({ default: m.GameTeamCard })));

export const PROJECT_PALETTE = [
  '#d99873', '#c9a24b', '#a4453f', '#85925a', '#bd9a63',
  '#00f2ff', '#ff2bd6', '#39ff8a', '#8a6bff', '#ffae00',
  '#6aa0d8', '#d86a9e',
];

const ACCENTS = {
  academia: [
    { name: 'Терракота', c: '#d99873' },
    { name: 'Охра', c: '#c9a24b' },
    { name: 'Бордо', c: '#a4453f' },
    { name: 'Олива', c: '#85925a' },
    { name: 'Латунь', c: '#bd9a63' },
  ],
  cyberpunk: [
    { name: 'Циан', c: '#00f2ff' },
    { name: 'Маджента', c: '#ff2bd6' },
    { name: 'Неон', c: '#39ff8a' },
    { name: 'Электрик', c: '#8a6bff' },
    { name: 'Янтарь', c: '#ffae00' },
  ],
  rowan: [
    { name: 'Рябина', c: '#d0342c' },
    { name: 'Клюква', c: '#941d1d' },
    { name: 'Аква', c: '#93d4d8' },
    { name: 'После грозы', c: '#4f8d95' },
    { name: 'Ржавчина', c: '#c86a3a' },
  ],
  dusk: [
    { name: 'Сирень', c: '#8350c4' },
    { name: 'Бледное небо', c: '#c9e0eb' },
    { name: 'Деним', c: '#7392b5' },
    { name: 'Аметист', c: '#b48ae6' },
    { name: 'Роза', c: '#d68ab0' },
  ],
};

const THEMES = [
  { id: 'academia', name: 'Дарк-академия', dots: ['#2c2420', '#463a33', '#d99873', '#ece3d6'] },
  { id: 'cyberpunk', name: 'Киберпанк', dots: ['#06060c', '#161630', '#00f2ff', '#ff2bd6'] },
  { id: 'rowan', name: 'Рябина', dots: ['#0b2224', '#336269', '#93d4d8', '#941d1d'] },
  { id: 'dusk', name: 'Сумерки', dots: ['#262423', '#402b47', '#8350c4', '#c9e0eb'] },
];

function statsFor(tasks, uid) {
  const today = startOfToday();
  const week = startOfWeek();
  let open = 0, doneToday = 0, doneWeek = 0;
  tasks.forEach((t) => {
    if (t.assigneeUid !== uid) return;
    // каждый пункт чеклиста считаем отдельной задачей; без чеклиста — сама задача
    const checklist = t.checklist || [];
    const hasList = checklist.length > 0;
    if (isActive(t)) {
      open += hasList ? checklist.filter((c) => !c.done).length : 1;
    }
    if (isClosed(t)) {
      const c = toDate(t.completedAt);
      const units = hasList ? checklist.length : 1;
      if (c && c >= today) doneToday += units;
      if (c && c >= week) doneWeek += units;
    }
  });
  return { open, doneToday, doneWeek };
}

// Настройка строкой; содержимое раскрывается по нажатию.
function Setting({ icon, title, note, children }) {
  return (
    <details className="setting">
      <summary className="link-row">
        <i className={icon} />
        <span><b>{title}</b>{note && <span className="dim">{note}</span>}</span>
        <i className="fa-solid fa-chevron-down dim" />
      </summary>
      <div className="setting-body">{children}</div>
    </details>
  );
}

export function ProfileView({ tasks, me, users, theme, setTheme, accent, setAccent, projectColors, setProjectColor, pushPrefs, calendarProjects = [], setCalendarProjects, onOpenGacha, onOpenSerbian, onOpenFood }) {
  const [view, setView] = useState(me.uid); // чьи смотрим
  const who = users.find((u) => u.uid === view) || me;
  const s = statsFor(tasks, view);
  const myProjects = projectsOf(tasks, me.uid);
  const [editProj, setEditProj] = useState(null);
  const customAccent = !(ACCENTS[theme] || []).some((a) => a.c === accent);

  return (
    <div>
      <nav className="link-list" aria-label="Разделы">
        {[
          ['fa-solid fa-bowl-food', 'Еда', 'план недели, холодильник, покупки', onOpenFood],
          ['fa-solid fa-language', 'Сербский', 'уроки, повторение слов, правила, видео', onOpenSerbian],
          ['fa-solid fa-star', 'Гача', 'крутки, гаранты, план развития и отряды', onOpenGacha],
        ].map(([icon, name, about, open]) => (
          <button key={name} type="button" className="link-row" onClick={open}>
            <i className={icon} />
            <span><b>{name}</b><span className="dim">{about}</span></span>
            <i className="fa-solid fa-chevron-right dim" />
          </button>
        ))}
      </nav>

      <div className="section-title">Мы</div>
      <div className="seg">
        {users.map((u) => (
          <button key={u.uid} type="button" className={view === u.uid ? 'on' : ''} aria-pressed={view === u.uid} onClick={() => setView(u.uid)}>
            <Avatar email={u.email} avatar={u.avatar} /> {u.name}
          </button>
        ))}
      </div>

      <div className="stats">
        <div className="stat"><div className="n">{s.open}</div><div className="l">Открыто</div></div>
        <div className="stat"><div className="n">{s.doneToday}</div><div className="l">За сегодня</div></div>
        <div className="stat"><div className="n">{s.doneWeek}</div><div className="l">За неделю</div></div>
      </div>

      {view !== me.uid && (
        <>
          <div className="section-title">Команда в Послемирье</div>
          <Suspense fallback={<div className="empty"><i className="fa-solid fa-spinner fa-spin" /></div>}>
            <GameTeamCard uid={who.uid} name={who.name} />
          </Suspense>
        </>
      )}

      {view === me.uid && (
        <>
          <div className="section-title">Настройки</div>
          <Setting icon="fa-solid fa-palette" title="Оформление" note={THEMES.find((t) => t.id === theme)?.name}>
          <div className="theme-pick">
            {THEMES.map((t) => (
              <button key={t.id} type="button" className={`opt ${theme === t.id ? 'on' : ''}`} onClick={() => setTheme(t.id)}>
                <span className="dots">{t.dots.map((c) => <i key={c} style={{ background: c }} />)}</span>
                {t.name}
              </button>
            ))}
          </div>

            <div className="set-label">Акцент</div>
          <div className="swatches">
            {(ACCENTS[theme] || []).map((a) => (
              <span
                key={a.c}
                className={`swatch ${accent === a.c ? 'on' : ''}`}
                style={{ background: a.c }}
                title={a.name}
                onClick={() => setAccent(a.c)}
              />
            ))}
            <label
              className={`swatch custom ${customAccent ? 'on' : ''}`}
              title="Свой цвет"
              style={customAccent ? { background: accent } : undefined}
            >
              <i className="fa-solid fa-eye-dropper" />
              <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
            </label>
          </div>
          </Setting>
          <Setting icon="fa-solid fa-tags" title="Проекты" note="цвета и показ в календаре">
            <div className="set-label">Цвета</div>
          {myProjects.length === 0 && <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>Появятся, когда заведёшь проекты в задачах.</p>}
          {myProjects.map((p) => (
            <div key={p}>
              <button type="button" className="proj-row" aria-expanded={editProj === p} onClick={() => setEditProj(editProj === p ? null : p)}>
                <span className="dot" style={{ background: projectColors[p] || 'var(--text-dim)' }} />
                <span>{p}</span>
                <span className="hint">{editProj === p ? 'скрыть' : 'изменить'}</span>
              </button>
              {editProj === p && (
                <div className="swatches" style={{ margin: '4px 0 12px' }}>
                  {PROJECT_PALETTE.map((c) => (
                    <span key={c} className={`swatch ${projectColors[p] === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setProjectColor(p, c)} />
                  ))}
                  <label
                    className={`swatch custom ${projectColors[p] && !PROJECT_PALETTE.includes(projectColors[p]) ? 'on' : ''}`}
                    title="Свой цвет"
                    style={projectColors[p] && !PROJECT_PALETTE.includes(projectColors[p]) ? { background: projectColors[p] } : undefined}
                  >
                    <i className="fa-solid fa-eye-dropper" />
                    <input type="color" value={projectColors[p] || '#888888'} onChange={(e) => setProjectColor(p, e.target.value)} />
                  </label>
                </div>
              )}
            </div>
          ))}

            <div className="set-label">Задачи в календаре</div>
          <p className="hint" style={{ marginTop: -4 }}>В календаре — события. Задачи со сроком попадают туда только из отмеченных проектов (у каждого свой выбор).</p>
          {myProjects.length === 0
            ? <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>Проектов пока нет.</p>
            : (
              <div className="chips cal-projects">
                {myProjects.map((p) => {
                  const on = calendarProjects.includes(p);
                  return (
                    <button key={p} type="button" className={`pill ${on ? 'on' : ''}`} aria-pressed={on}
                      onClick={() => setCalendarProjects?.(on ? calendarProjects.filter((x) => x !== p) : [...calendarProjects, p])}>
                      <i className="dot" style={{ background: projectColors[p] || 'var(--text-dim)' }} />
                      {p}
                      {on && <i className="fa-solid fa-check" />}
                    </button>
                  );
                })}
              </div>
            )}
          </Setting>
          <Setting icon="fa-solid fa-bell" title="Уведомления на телефон">
            <PushSettings me={me} prefs={pushPrefs} />
          </Setting>
          <Setting icon="fa-solid fa-shoe-prints" title="Шаги с iPhone" note="монеты в игре">
            <StepsSettings me={me} />
          </Setting>

          <button className="btn btn-ghost btn-block" style={{ marginTop: 28, color: 'var(--text-dim)' }} onClick={() => signOut(auth)}>
            Выйти · {me.email}
          </button>
        </>
      )}
    </div>
  );
}

export { ACCENTS };
