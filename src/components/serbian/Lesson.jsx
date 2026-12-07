import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildWordSession, checkAnswer, shuffle, normalize, wordKey, POINTS, lessonPoints, toLatin,
} from '../../lib/serbian';
import { speak, speakAll, stopSpeech } from '../../lib/tts';
import { Sr, SpeakBtn, WordCard, Options, Feedback, Bar, useAutoplay, useSpeakOnShow } from './parts';

// Экран урока на весь раздел: шапка с прогрессом и крестиком, тело по типу урока.
export function LessonScreen({ lesson, pool, repeat, onExit, onFinish }) {
  const [result, setResult] = useState(null);
  useEffect(() => () => stopSpeech(), []);
  const finish = (r) => {
    const pts = repeat ? 5 : lessonPoints(lesson.type, r.mistakes);
    const res = { ...r, pts };
    setResult(res);
    onFinish(res);
  };
  if (result) return <Result lesson={lesson} result={result} repeat={repeat} onExit={onExit} />;
  return (
    <div className="sr-lesson">
      {lesson.type === 'words' && <WordsRunner lesson={lesson} pool={pool} onExit={onExit} onDone={finish} />}
      {(lesson.type === 'rule' || lesson.type === 'drill') && <RuleRunner lesson={lesson} onExit={onExit} onDone={finish} />}
      {lesson.type === 'dialog' && <DialogRunner lesson={lesson} onExit={onExit} onDone={finish} />}
    </div>
  );
}

function Top({ title, value, max, onExit }) {
  return (
    <div className="sr-top">
      <button type="button" className="icon-btn" onClick={onExit} aria-label="Выйти из урока"><i className="fa-solid fa-xmark" /></button>
      <div className="sr-top-main">
        <div className="sr-top-title">{title}</div>
        {max > 0 && <Bar value={value} max={max} className="sr-top-bar" />}
      </div>
      {max > 0 && <div className="sr-top-count">{Math.min(value + 1, max)}/{max}</div>}
    </div>
  );
}

/* ---------- Урок слов ---------- */

function WordsRunner({ lesson, pool, onExit, onDone }) {
  const [autoplay] = useAutoplay();
  const [steps, setSteps] = useState(() => buildWordSession(lesson.words, pool));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(null);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState(null); // null | ok | almost | wrong
  const missed = useRef(new Set());
  const step = steps[i];

  const next = () => {
    setPicked(null); setTyped(''); setStatus(null);
    if (i + 1 >= steps.length) {
      onDone({ mistakes: missed.current.size, missed: [...missed.current], words: lesson.words });
    } else setI(i + 1);
  };
  const fail = (s) => {
    if (s.w) missed.current.add(wordKey(s.w));
    // ошибочное задание вернётся в конце (один раз)
    if (!s.retry) setSteps((list) => [...list, { ...s, retry: true, options: s.options ? shuffle(s.options) : s.options }]);
  };

  const check = () => {
    if (status) return next();
    const s = step;
    if (s.kind === 'type') {
      const r = checkAnswer(typed, [s.w.sr, ...(s.w.alt || [])]);
      setStatus(r);
      if (r === 'wrong') fail(s);
      speak(s.w.sr);
      return;
    }
    if (!picked) return;
    const right = s.kind === 'ru2sr' ? s.w.sr : s.w.ru;
    const ok = picked === right;
    setStatus(ok ? 'ok' : 'wrong');
    if (!ok) fail(s);
    if (s.kind !== 'ru2sr' || ok) speak(s.w.sr);
  };

  useSpeakOnShow(step?.kind === 'intro' || step?.kind === 'listen' ? step.w.sr : null, autoplay, [i]);

  if (!step) return null;
  const canCheck = status || picked || (step.kind === 'type' && typed.trim());
  return (
    <>
      <Top title={lesson.title} value={i} max={steps.length} onExit={onExit} />
      <div className="sr-body">
        {step.kind === 'intro' && (
          <>
            <div className="sr-kicker">Новое слово</div>
            <WordCard w={step.w} />
          </>
        )}
        {(step.kind === 'sr2ru' || step.kind === 'listen' || step.kind === 'ru2sr') && (
          <>
            <div className="sr-kicker">{step.kind === 'listen' ? 'Послушай и выбери перевод' : 'Выбери перевод'}</div>
            <div className="sr-prompt">
              {step.kind === 'sr2ru' && <><SpeakBtn text={step.w.sr} /><Sr text={step.w.sr} size="lg" /></>}
              {step.kind === 'listen' && (
                <>
                  <SpeakBtn text={step.w.sr} size="xl" />
                  <SpeakBtn text={step.w.sr} slow />
                  {status && <Sr text={step.w.sr} size="lg" />}
                </>
              )}
              {step.kind === 'ru2sr' && <div className="sr-ru-big">{step.w.ru}</div>}
            </div>
            <Options options={step.options} picked={picked} checked={!!status}
              right={step.kind === 'ru2sr' ? step.w.sr : step.w.ru} onPick={setPicked} serbian={step.kind === 'ru2sr'} />
            <Feedback status={status}>{status === 'wrong' && <><Sr text={step.w.sr} inline /> — {step.w.ru}</>}</Feedback>
          </>
        )}
        {step.kind === 'type' && (
          <>
            <div className="sr-kicker">Напиши по-сербски</div>
            <div className="sr-prompt"><div className="sr-ru-big">{step.w.ru}</div></div>
            <label className="sr-label" htmlFor="sr-type">Кириллицей или латиницей</label>
            <input id="sr-type" className="input sr-input" value={typed} autoComplete="off" autoCapitalize="off" spellCheck={false}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && canCheck) check(); }}
              disabled={!!status} placeholder={step.w.sr.length > 3 ? `${step.w.sr[0]}…` : ''} />
            <Feedback status={status}>
              {status === 'almost' && <>Проверь буквы č ć š ž đ: правильно <Sr text={step.w.sr} inline /></>}
              {status === 'wrong' && <>Правильно: <Sr text={step.w.sr} inline /></>}
            </Feedback>
          </>
        )}
        {step.kind === 'match' && <Match pairs={step.pairs} onDone={(errs) => { errs.forEach((k) => missed.current.add(k)); next(); }} />}
      </div>
      {step.kind !== 'match' && (
        <div className="sr-foot">
          <button type="button" className="btn btn-accent btn-block sr-cta" disabled={step.kind !== 'intro' && !canCheck}
            onClick={step.kind === 'intro' ? next : check}>
            {step.kind === 'intro' ? 'Понятно, дальше' : status ? 'Дальше' : 'Проверить'}
          </button>
        </div>
      )}
    </>
  );
}

// Пары: тапни сербское слово, затем перевод.
function Match({ pairs, onDone }) {
  const right = useMemo(() => shuffle(pairs.map((w) => w.ru)), [pairs]);
  const [sel, setSel] = useState(null);
  const [done, setDone] = useState(new Set());
  const [bad, setBad] = useState(null);
  const errs = useRef(new Set());
  const pickRu = (ru) => {
    if (!sel) return;
    if (sel.ru === ru) {
      const d = new Set(done); d.add(sel.sr); setDone(d); setSel(null);
      if (d.size === pairs.length) setTimeout(() => onDone([...errs.current]), 350);
    } else {
      errs.current.add(wordKey(sel)); setBad(ru); setTimeout(() => setBad(null), 500);
    }
  };
  return (
    <>
      <div className="sr-kicker">Собери пары</div>
      <div className="sr-match">
        <div>
          {pairs.map((w) => (
            <button key={w.sr} type="button" disabled={done.has(w.sr)}
              className={`sr-opt ${sel?.sr === w.sr ? 'picked' : ''} ${done.has(w.sr) ? 'ok gone' : ''}`}
              onClick={() => { setSel(w); speak(w.sr); }}><Sr text={w.sr} size="sm" /></button>
          ))}
        </div>
        <div>
          {right.map((ru) => {
            const isDone = pairs.some((w) => w.ru === ru && done.has(w.sr));
            return (
              <button key={ru} type="button" disabled={isDone} className={`sr-opt ${isDone ? 'ok gone' : ''} ${bad === ru ? 'wrong' : ''}`}
                onClick={() => pickRu(ru)}>{ru}</button>
            );
          })}
        </div>
      </div>
    </>
  );
}

/* ---------- Правило ---------- */

function RuleRunner({ lesson, onExit, onDone }) {
  const [phase, setPhase] = useState(lesson.type === 'drill' ? 'do' : 'read');
  const [list, setList] = useState(() => lesson.exercises.map((e) => ({ ...e, options: e.options ? shuffle(e.options) : null })));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(null);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState(null);
  const mistakes = useRef(0);
  const ex = list[i];
  const full = ex ? ex.q.replace('___', ex.a[0]) : '';

  const next = () => {
    setPicked(null); setTyped(''); setStatus(null);
    if (i + 1 >= list.length) onDone({ mistakes: mistakes.current });
    else setI(i + 1);
  };
  const check = () => {
    if (status) return next();
    const r = checkAnswer(ex.options ? picked : typed, ex.a);
    setStatus(r);
    if (r === 'wrong') {
      mistakes.current += 1;
      if (!ex.retry) setList((l) => [...l, { ...ex, retry: true }]);
    }
    speak(full);
  };

  if (phase === 'read') {
    return (
      <>
        <Top title={lesson.title} value={0} max={0} onExit={onExit} />
        <div className="sr-body">
          <div className="sr-kicker">Правило</div>
          <h2 className="sr-h">{lesson.title}</h2>
          <RuleText lesson={lesson} />
        </div>
        <div className="sr-foot">
          <button type="button" className="btn btn-accent btn-block sr-cta" onClick={() => setPhase('do')}>
            К упражнениям · {lesson.exercises.length}
          </button>
        </div>
      </>
    );
  }
  const canCheck = status || (ex.options ? picked : typed.trim());
  return (
    <>
      <Top title={lesson.title} value={i} max={list.length} onExit={onExit} />
      <div className="sr-body">
        <div className="sr-kicker">{ex.options ? 'Выбери вариант' : 'Впиши слово'}</div>
        {ex.from && <div className="hint sr-from">{ex.from}</div>}
        <div className="sr-q card">
          <Sr text={ex.q} size="md" />
          {ex.ru && <div className="sr-ex-ru">{ex.ru}</div>}
        </div>
        {ex.options ? (
          <Options options={ex.options} picked={picked} checked={!!status}
            right={ex.options.find((o) => normalize(o) === normalize(ex.a[0]))} onPick={setPicked} serbian />
        ) : (
          <>
            <label className="sr-label" htmlFor="sr-rule-in">Ответ — кириллицей или латиницей</label>
            <input id="sr-rule-in" className="input sr-input" value={typed} disabled={!!status} autoComplete="off" autoCapitalize="off" spellCheck={false}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && canCheck) check(); }} />
          </>
        )}
        <Feedback status={status}>
          <div className="sr-fb-line"><SpeakBtn text={full} size="sm" /><Sr text={full} size="sm" /></div>
          {status === 'almost' && <div>Проверь č ć š ž đ.</div>}
          {ex.why && <div className="sr-why">{ex.why}</div>}
        </Feedback>
        <details className="sr-peek" key={ex.rule?.id || lesson.id}>
          <summary>Подсмотреть правило{ex.rule ? `: ${ex.rule.title}` : ''}</summary>
          <RuleText lesson={ex.rule || lesson} />
        </details>
      </div>
      <div className="sr-foot">
        <button type="button" className="btn btn-accent btn-block sr-cta" disabled={!canCheck} onClick={check}>{status ? 'Дальше' : 'Проверить'}</button>
      </div>
    </>
  );
}

export function RuleText({ lesson }) {
  return (
    <div className="sr-rule">
      {lesson.text.map((p, k) => <p key={k}>{p}</p>)}
      {lesson.table && (
        <div className="sr-table-wrap">
          <table className="sr-table">
            <tbody>
              {lesson.table.map((row, r) => (
                <tr key={r}>{row.map((c, k) => (r === 0 ? <th key={k}>{c}</th> : <td key={k}>{c}{/[а-шђјљњћџ]/i.test(c) && <span className="sr-lat"> {toLatin(c)}</span>}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------- Диалог ---------- */

function DialogRunner({ lesson, onExit, onDone }) {
  const roles = Object.keys(lesson.roles);
  const voiceOf = (r) => (roles.indexOf(r) % 2 ? 'm' : 'f');
  const [showRu, setShowRu] = useState(true);
  const [role, setRole] = useState(null); // играю за…
  const [open, setOpen] = useState(new Set());
  const [playing, setPlaying] = useState(-1);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.(), []);

  const playAll = () => {
    if (playing >= 0) { stopRef.current?.(); return; }
    stopRef.current = speakAll(lesson.lines.map((l) => ({ text: l.sr, voice: voiceOf(l.r) })), setPlaying);
  };
  return (
    <>
      <Top title={lesson.title} value={0} max={0} onExit={onExit} />
      <div className="sr-body">
        <div className="sr-kicker">Диалог</div>
        <h2 className="sr-h">{lesson.title}</h2>
        <div className="sr-dialog-tools">
          <button type="button" className={`pill ${playing >= 0 ? 'on' : ''}`} onClick={playAll}>
            <i className={playing >= 0 ? 'fa-solid fa-stop' : 'fa-solid fa-play'} /> {playing >= 0 ? 'Стоп' : 'Слушать весь'}
          </button>
          <button type="button" className={`pill ${showRu ? 'on' : ''}`} onClick={() => setShowRu(!showRu)}>Перевод</button>
          {roles.map((r) => (
            <button key={r} type="button" className={`pill ${role === r ? 'on' : ''}`} onClick={() => { setRole(role === r ? null : r); setOpen(new Set()); }}>
              Я — {lesson.roles[r]}
            </button>
          ))}
        </div>
        {role && <p className="hint">Твои реплики скрыты: скажи вслух (или партнёру), потом открой и сверь.</p>}
        <div className="sr-dialog">
          {lesson.lines.map((ln, k) => {
            const mine = role === ln.r;
            const hidden = mine && !open.has(k);
            return (
              <div key={k} className={`sr-line ${roles.indexOf(ln.r) % 2 ? 'right' : ''} ${playing === k ? 'now' : ''}`}>
                <div className="sr-who">{lesson.roles[ln.r]}</div>
                <div className="sr-bubble">
                  {hidden ? (
                    <button type="button" className="sr-reveal" onClick={() => setOpen(new Set([...open, k]))}>
                      {showRu ? ln.ru : 'Твоя реплика'} · <b>показать</b>
                    </button>
                  ) : (
                    <>
                      <div className="sr-line-row"><Sr text={ln.sr} size="sm" /><SpeakBtn text={ln.sr} voice={voiceOf(ln.r)} size="sm" /></div>
                      {showRu && <div className="sr-ex-ru">{ln.ru}</div>}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {lesson.notes?.length > 0 && (
          <div className="sr-notes card">
            {lesson.notes.map((n, k) => <p key={k}><i className="fa-solid fa-lightbulb" /> {n}</p>)}
          </div>
        )}
      </div>
      <div className="sr-foot">
        <button type="button" className="btn btn-accent btn-block sr-cta" onClick={() => onDone({ mistakes: 0 })}>Готово · +{POINTS.dialog}</button>
      </div>
    </>
  );
}

/* ---------- Итог ---------- */

function Result({ lesson, result, repeat, onExit }) {
  const base = repeat ? 5 : POINTS[lesson.type];
  return (
    <div className="sr-result">
      <div className="sr-result-ico"><i className="fa-solid fa-check" /></div>
      <h2 className="sr-h">Браво!</h2>
      <p className="hint">{lesson.type === 'drill' ? `Заданий: ${lesson.exercises.length}${result.mistakes ? `, ошибок: ${result.mistakes}` : ', без ошибок'}` : `«${lesson.title}» ${repeat ? 'повторён' : 'пройден'}`}</p>
      <div className="card sr-pts">
        <div><span>{repeat ? 'Повтор урока' : lesson.type === 'drill' ? 'Тренировка' : 'Урок пройден'}</span><span>+{base}</span></div>
        {result.pts > base && <div><span>Без ошибок</span><span>+{result.pts - base}</span></div>}
        <div className="sum"><span>Итого</span><span>+{result.pts}</span></div>
      </div>
      {lesson.type === 'words' && (
        <div className="card sr-learned">
          <div className="hint">Слова ушли в повторение{result.mistakes ? `, ошибок: ${result.mistakes}` : ''}</div>
          <div>{lesson.words.map((w) => w.sr).join(' · ')}</div>
        </div>
      )}
      <button type="button" className="btn btn-accent btn-block sr-cta" onClick={onExit}>Продолжить</button>
    </div>
  );
}

