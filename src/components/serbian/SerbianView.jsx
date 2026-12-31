import { useEffect, useMemo, useRef, useState } from 'react';
import {
  indexWords, lessonState, nextLesson, allLessons, schedule, newCard, wordKey, liveStreak, todayPts,
  DEFAULT_GOAL, POINTS, dueCards, addActivity, ruleList, buildDrill, dayKeyOf, DRILL_SIZE,
} from '../../lib/serbian';
import { browserVoice, onVoices, loadAudioIndex } from '../../lib/tts';
import { subscribeProgress, subscribeCards, award, saveCards, saveSettings } from '../../lib/serbianDb';
import { PACKS, COMING, loadPacks } from '../../serbian/packs/index.js';
import BOOKS from '../../serbian/textbooks.json';
import { Seg, Sheet, Switch, loadPref, savePref } from '../Sheet';
import { Avatar } from '../Avatar';
import { Tabs } from '../ScreenHead';
import { Bar, useAutoplay } from './parts';
import { LessonScreen } from './Lesson';
import { ReviewScreen, ReviewCard } from './Review';
import { Dictionary, Videos, Talk } from './Library';

// Неправильные варианты — из того же пака (похожий уровень), иначе из всех.
function lessonPool(pool, lesson) {
  const pack = lesson.id.split('-')[0];
  const same = pool.filter((w) => w.pack === pack);
  return same.length >= 12 ? same : pool;
}

const TYPE = {
  words: ['fa-solid fa-language', 'слова'],
  rule: ['fa-solid fa-scale-balanced', 'правило'],
  dialog: ['fa-solid fa-comments', 'диалог'],
};

export function SerbianView({ me, users }) {
  const partner = users.find((u) => u.uid !== me.uid);
  const [packs, setPacks] = useState(null);
  const [progress, setProgress] = useState({});
  const [cards, setCards] = useState({});
  const [pp, setPp] = useState({}); // прогресс партнёра
  const [tab, setTabState] = useState(() => loadPref('srTab', 'path'));
  const setTab = (t) => { setTabState(t); savePref('srTab', t); };
  const [packId, setPackIdState] = useState(() => loadPref('srPack', 'a1'));
  const setPackId = (p) => { setPackIdState(p); savePref('srPack', p); };
  const [lesson, setLesson] = useState(null); // { lesson, repeat }
  const [reviewing, setReviewing] = useState(false);
  const [settings, setSettings] = useState(false);

  useEffect(() => { loadPacks().then(setPacks); loadAudioIndex(); }, []);
  useEffect(() => {
    const u = [subscribeProgress(me.uid, setProgress), subscribeCards(me.uid, setCards)];
    if (partner) u.push(subscribeProgress(partner.uid, setPp));
    return () => u.forEach((f) => f());
  }, [me.uid, partner?.uid]);

  // Баллы начисляем от самого свежего состояния: быстрые нажатия в повторе не теряют очков.
  const pRef = useRef(progress);
  useEffect(() => { pRef.current = progress; }, [progress]);
  const give = (pts, extra) => {
    const prev = pRef.current;
    pRef.current = { ...prev, ...addActivity(prev, pts) };
    award(me.uid, prev, pts, extra);
  };

  const words = useMemo(() => (packs ? indexWords(packs) : new Map()), [packs]);
  const pool = useMemo(() => [...words.values()], [words]);
  const pack = packs?.find((p) => p.id === packId) || packs?.[0];
  const done = progress.done || {};
  const goal = progress.goal || DEFAULT_GOAL;
  const streak = liveStreak(progress);
  const today = todayPts(progress);

  if (!packs) return <div className="empty"><i className="fa-solid fa-spinner fa-spin" /> Загружаю уроки…</div>;

  const startLesson = (l) => { setLesson({ lesson: l, repeat: !!done[l.id] }); window.scrollTo(0, 0); };
  // Тренировка: полные баллы раз в день, дальше — как повтор урока.
  const startDrill = () => {
    const d = buildDrill(packs, done);
    if (d) { setLesson({ lesson: d, repeat: progress.drillDay === dayKeyOf() }); window.scrollTo(0, 0); }
  };

  if (lesson) {
    return (
      <LessonScreen lesson={lesson.lesson} pool={lessonPool(pool, lesson.lesson)} repeat={lesson.repeat}
        onExit={() => setLesson(null)}
        onFinish={(res) => {
          if (lesson.lesson.type === 'drill') return give(res.pts, { drill: true });
          give(res.pts, { lesson: { id: lesson.lesson.id, mistakes: res.mistakes } });
          if (lesson.lesson.type === 'words') {
            const missed = new Set(res.missed || []);
            const now = Date.now();
            const fresh = lesson.lesson.words.map((w) => wordKey(w)).filter((k) => !cards[k])
              .map((k) => [k, schedule(newCard(now), missed.has(k) ? 2 : 3, now)]);
            saveCards(me.uid, fresh);
          }
        }} />
    );
  }
  if (reviewing) {
    return (
      <ReviewScreen words={words} cards={cards} onExit={() => setReviewing(false)}
        onGrade={(key, card) => { saveCards(me.uid, [[key, card]]); give(POINTS.review); }} />
    );
  }

  const states = pack ? lessonState(pack, done) : {};
  const nxt = pack ? nextLesson(pack, done) : null;
  const packDone = pack ? allLessons(pack).filter((l) => done[l.id]).length : 0;
  const packTotal = pack ? allLessons(pack).length : 0;

  return (
    <div className="sr">
      <div className="stats sr-stats">
        <div className="stat"><div className="n">{streak}</div><div className="l">дней подряд</div></div>
        <div className="stat"><div className="n">{progress.points || 0}</div><div className="l">баллов</div></div>
        <div className="stat"><div className="n">{Object.keys(cards).length}</div><div className="l">слов в памяти</div></div>
      </div>
      <div className="sr-goal">
        <div className="sr-goal-row">
          <span>Цель дня</span><span className="hint">{today} / {goal}</span>
          <button type="button" className="icon-btn" onClick={() => setSettings(true)} aria-label="Настройки сербского"><i className="fa-solid fa-sliders" /></button>
        </div>
        <Bar value={today} max={goal} />
      </div>

      <Tabs value={tab} onChange={setTab} options={[
        ['path', 'Уроки'], ['grammar', 'Правила'], ['book', 'Учебники'], ['review', 'Повтор'], ['dict', 'Словарь'], ['video', 'Видео'], ['talk', 'Вдвоём'],
      ]} />

      <VoiceHint />

      {tab === 'path' && pack && (
        <>
          <div className="chips sr-chips">
            {packs.map((p) => (
              <button key={p.id} type="button" className={`pill ${pack.id === p.id ? 'on' : ''}`} onClick={() => setPackId(p.id)}>
                {PACKS.find((x) => x.id === p.id)?.short || p.title}
              </button>
            ))}
            {COMING.filter((c) => !packs.some((p) => p.id === c.id)).map((c) => (
              <button key={c.id} type="button" className="pill" disabled title="Скоро">{c.short} · скоро</button>
            ))}
          </div>
          <div className="sr-pack-head">
            <b>{pack.title}</b>
            <span className="hint">{packDone} / {packTotal} уроков</span>
          </div>
          {pack.about && <p className="hint">{pack.about}</p>}
          {nxt && (
            <button type="button" className="btn btn-accent btn-block sr-cta" onClick={() => startLesson(nxt)}>
              <i className={TYPE[nxt.type][0]} /> Продолжить: {nxt.title}
            </button>
          )}
          <ReviewCard cards={cards} words={words} onStart={() => setReviewing(true)} />
          {pack.modules.map((m) => <Module key={m.id} m={m} states={states} done={done} nextId={nxt?.id} onOpen={startLesson} />)}
        </>
      )}
      {tab === 'grammar' && pack && (
        <Grammar packs={packs} pack={pack} done={done} onPack={setPackId} onOpen={startLesson} onDrill={startDrill}
          drilledToday={progress.drillDay === dayKeyOf()} />
      )}
      {tab === 'book' && <Textbooks packs={packs} done={done} onOpen={startLesson} />}
      {tab === 'review' && (
        <>
          <ReviewCard cards={cards} words={words} onStart={() => setReviewing(true)} />
          <ReviewForecast cards={cards} />
        </>
      )}
      {tab === 'dict' && <Dictionary words={words} cards={cards} packs={packs} onAdd={(k, c) => saveCards(me.uid, [[k, c]])} />}
      {tab === 'video' && (
        <Videos progress={progress}
          onWatched={(id) => give(POINTS.video, { video: id })}
          onSaveMine={(list) => saveSettings(me.uid, { myVideos: list })} />
      )}
      {tab === 'talk' && (
        <>
          {partner && <Partner partner={partner} pp={pp} me={me} progress={progress} />}
          <Talk packs={packs} progress={progress} onTalked={(id) => give(15, { talk: id })} />
        </>
      )}

      {settings && <Settings goal={goal} onGoal={(g) => saveSettings(me.uid, { goal: g })} onClose={() => setSettings(false)} />}
    </div>
  );
}

function Grammar({ packs, pack, done, onPack, onOpen, onDrill, drilledToday }) {
  const all = ruleList(packs);
  const learned = all.filter((r) => done[r.lesson.id]).length;
  const rules = all.filter((r) => r.pack.id === pack.id);
  const packDone = rules.filter((r) => done[r.lesson.id]).length;
  return (
    <>
      <div className="sr-drill">
        <div>
          <b>Смешанная тренировка</b>
          <div className="hint">
            {learned
              ? `${DRILL_SIZE} заданий вперемешку из пройденных правил (${learned} из ${all.length}) · ${drilledToday ? 'сегодня уже было, +5' : `+${POINTS.drill}`}`
              : 'Откроется, когда пройдёшь хотя бы одно правило'}
          </div>
        </div>
        <button type="button" className="btn btn-accent" disabled={!learned} onClick={onDrill}>
          <i className="fa-solid fa-dumbbell" /> Начать
        </button>
      </div>
      <div className="chips sr-chips">
        {packs.map((p) => (
          <button key={p.id} type="button" className={`pill ${pack.id === p.id ? 'on' : ''}`} onClick={() => onPack(p.id)}>
            {PACKS.find((x) => x.id === p.id)?.short || p.title}
          </button>
        ))}
      </div>
      <div className="sr-pack-head">
        <b>Правила · {pack.title}</b>
        <span className="hint">{packDone} / {rules.length} пройдено</span>
      </div>
      <p className="hint">Нажми на правило: сначала объяснение с примерами, потом упражнения с автопроверкой.</p>
      <div className="sr-lessons sr-rules">
        {rules.map(({ module: m, lesson: l }) => {
          const ok = !!done[l.id];
          return (
            <button key={l.id} type="button" className={`sr-lrow ${ok ? 'done' : ''}`} onClick={() => onOpen(l)}>
              <span className="sr-ldot">{ok ? <i className="fa-solid fa-check" /> : <i className={TYPE.rule[0]} />}</span>
              <span className="sr-lmain">
                <span>{l.title}</span>
                <span className="hint">{m.title} · {l.exercises.length} заданий</span>
              </span>
              <span className="hint">{ok ? 'повторить' : `+${POINTS.rule}`}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function LessonRow({ l, st, next = false, from = '', onOpen }) {
  return (
    <button type="button" className={`sr-lrow ${st || ''} ${next ? 'next' : ''}`} onClick={() => onOpen(l)}>
      <span className="sr-ldot">{st === 'done' ? <i className="fa-solid fa-check" /> : <i className={TYPE[l.type][0]} />}</span>
      <span className="sr-lmain">
        <span>{l.title}</span>
        <span className="hint">{from && `${from} · `}{TYPE[l.type][1]}{l.words ? ` · ${l.words.length} слов` : ''}{l.exercises ? ` · ${l.exercises.length} заданий` : ''}</span>
      </span>
      <span className="hint">{st === 'done' ? 'повторить' : `+${POINTS[l.type]}`}</span>
    </button>
  );
}

// Указатель: урок бумажного учебника → наши правила и слова на ту же тему.
function Textbooks({ packs, done, onOpen }) {
  const [bookId, setBookIdState] = useState(() => loadPref('srBook', BOOKS[0].id));
  const setBookId = (b) => { setBookIdState(b); savePref('srBook', b); };
  const [openN, setOpenNState] = useState(() => loadPref('srBookOpen', ''));
  const setOpenN = (k) => { setOpenNState(k); savePref('srBookOpen', k); };
  const book = BOOKS.find((b) => b.id === bookId) || BOOKS[0];
  const byId = useMemo(() => new Map(packs.flatMap((p) => allLessons(p)
    .map((l) => [l.id, { l, from: PACKS.find((x) => x.id === p.id)?.short || p.title }]))), [packs]);
  return (
    <>
      <div className="chips sr-chips">
        {BOOKS.map((b) => (
          <button key={b.id} type="button" className={`pill ${b.id === book.id ? 'on' : ''}`} onClick={() => setBookId(b.id)}>{b.short}</button>
        ))}
      </div>
      <div className="sr-pack-head"><b>{book.title}</b></div>
      <p className="hint">{book.by}. Открой урок, который проходишь по книге: внутри правила и слова курса на ту же тему.</p>
      {book.lessons.map((t) => {
        const key = `${book.id}-${t.n}`;
        const open = openN === key;
        const groups = [['Правила', t.rules], ['Слова', t.words]]
          .map(([name, list]) => [name, list.map((id) => byId.get(id)).filter(Boolean)]).filter(([, list]) => list.length);
        const all = groups.flatMap(([, list]) => list);
        return (
          <div key={key} className="sr-module">
            <button type="button" className="sr-module-head" onClick={() => setOpenN(open ? '' : key)} aria-expanded={open}>
              <span>
                <b>{book.unit} {t.n}. {t.title}</b>
                <span className="hint">пройдено {all.filter(({ l }) => done[l.id]).length} / {all.length}</span>
              </span>
              <i className={`fa-solid fa-chevron-${open ? 'up' : 'down'}`} />
            </button>
            {open && groups.map(([name, list]) => (
              <div key={name}>
                <div className="hint sr-book-group">{name}</div>
                <div className="sr-lessons">
                  {list.map(({ l, from }) => <LessonRow key={l.id} l={l} st={done[l.id] ? 'done' : ''} from={from} onOpen={onOpen} />)}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}

function Module({ m, states, nextId, onOpen }) {
  const hasNext = m.lessons.some((l) => l.id === nextId);
  const doneN = m.lessons.filter((l) => states[l.id] === 'done').length;
  const [open, setOpen] = useState(hasNext);
  useEffect(() => { if (hasNext) setOpen(true); }, [hasNext]);
  return (
    <div className="sr-module">
      <button type="button" className="sr-module-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <b>{m.title}</b>
          <span className="hint">{doneN} / {m.lessons.length}{m.about ? ` · ${m.about}` : ''}</span>
        </span>
        <i className={`fa-solid fa-chevron-${open ? 'up' : 'down'}`} />
      </button>
      {open && (
        <div className="sr-lessons">
          {m.lessons.map((l) => <LessonRow key={l.id} l={l} st={states[l.id]} next={l.id === nextId} onOpen={onOpen} />)}
        </div>
      )}
    </div>
  );
}

// Сколько карточек придёт на повтор в ближайшие дни.
function ReviewForecast({ cards }) {
  const now = Date.now();
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const end = new Date(); end.setHours(23, 59, 59, 999); end.setDate(end.getDate() + d);
    return Object.values(cards).filter((c) => c && c.due <= end.getTime() && (d === 0 || c.due > end.getTime() - 864e5)).length;
  });
  const max = Math.max(1, ...days);
  const due = dueCards(cards, now).length;
  return (
    <div className="card sr-forecast">
      <div className="hint">Сейчас к повтору: {due}. Прогноз на неделю:</div>
      <div className="sr-fc">
        {days.map((n, d) => (
          <div key={d} className="sr-fc-col">
            <span className="sr-fc-n">{n}</span>
            <span className="sr-fc-bar" style={{ height: `${Math.round((n / max) * 60) + 2}px` }} />
            <span className="hint">{d === 0 ? 'сег' : d === 1 ? 'завт' : `+${d}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Partner({ partner, pp, me, progress }) {
  return (
    <div className="sr-partner">
      <div className="sr-partner-row">
        <Avatar email={me.email} avatar={me.avatar} />
        <span><b>{me.name}</b><span className="hint">{liveStreak(progress)} дн. · сегодня {todayPts(progress)} · всего {progress.points || 0}</span></span>
      </div>
      <div className="sr-partner-row">
        <Avatar email={partner.email} avatar={partner.avatar} />
        <span><b>{partner.name}</b><span className="hint">{liveStreak(pp)} дн. · сегодня {todayPts(pp)} · всего {pp.points || 0}</span></span>
      </div>
    </div>
  );
}

// Предупреждение, если на устройстве нет сербского голоса и готовых mp3.
function VoiceHint() {
  const [v, setV] = useState(() => browserVoice().kind);
  const [mp3, setMp3] = useState(true);
  useEffect(() => {
    loadAudioIndex().then((s) => setMp3(s.size > 0));
    return onVoices(() => setV(browserVoice().kind));
  }, []);
  if (mp3 || v === 'sr') return null;
  return (
    <p className="hint sr-voice-hint">
      <i className="fa-solid fa-volume-low" /> {v === 'hr'
        ? 'Сербского голоса на устройстве нет — читает хорватский голос (произношение почти такое же).'
        : 'На этом устройстве нет сербского голоса. Озвучка заработает после генерации mp3 или в браузере Edge.'}
    </p>
  );
}

function Settings({ goal, onGoal, onClose }) {
  const [autoplay, setAutoplay] = useAutoplay();
  return (
    <Sheet title="Настройки" onClose={onClose}>
      <div className="section-title">Цель дня, баллов</div>
      <Seg value={goal} onChange={onGoal} options={[[30, '30 · легко'], [50, '50 · норма'], [100, '100 · интенсив']]} />
      <div className="section-title">Озвучка</div>
      <Switch on={autoplay} onChange={setAutoplay} label="Произносить новые слова автоматически" />
      <div className="section-title">Баллы</div>
      <p className="hint">
        Урок слов +{POINTS.words}, правило +{POINTS.rule}, диалог +{POINTS.dialog}, без ошибок +{POINTS.perfect},
        видео +{POINTS.video}, повтор +{POINTS.review} за карточку, разговор вдвоём +15, повтор урока +5.
        Пропуск одного дня раз в неделю серию не обнуляет.
      </p>
    </Sheet>
  );
}
