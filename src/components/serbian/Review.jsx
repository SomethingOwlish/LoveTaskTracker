import { useEffect, useMemo, useState } from 'react';
import { GRADES, schedule, dueLabel, reviewKind, dueCards, memoryStats } from '../../lib/serbian';
import { stopSpeech } from '../../lib/tts';
import { Sr, SpeakBtn, WordCard, Bar, useAutoplay, useSpeakOnShow } from './parts';

const LIMIT = 30;

// Сессия повторения: сначала вспомни, потом открой ответ и оцени — интервал посчитается сам.
export function ReviewScreen({ words, cards, onGrade, onExit }) {
  const [autoplay] = useAutoplay();
  // очередь фиксируем на старте, «снова» добавляет в конец
  const [queue, setQueue] = useState(() => dueCards(cards).filter((k) => words.has(k)).slice(0, LIMIT));
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [local, setLocal] = useState({}); // свежие состояния карточек в этой сессии
  useEffect(() => () => stopSpeech(), []);

  const key = queue[i];
  const w = key && words.get(key);
  const card = key && (local[key] || cards[key]);
  const kind = reviewKind(card, i);
  useSpeakOnShow(w && kind === 'listen' ? w.sr : null, autoplay, [i]);

  const now = Date.now();
  const previews = useMemo(() => (card ? GRADES.map((g) => ({ ...g, due: schedule(card, g.g, now).due - now })) : []), [card, i]); // eslint-disable-line

  if (!w) {
    return (
      <div className="sr-result">
        <div className="sr-result-ico"><i className="fa-solid fa-mug-hot" /></div>
        <h2 className="sr-h">{queue.length ? 'Повторение готово' : 'Пока нечего повторять'}</h2>
        <p className="hint">{queue.length ? `Повторено карточек: ${queue.length}.` : 'Пройди урок слов — новые слова появятся здесь завтра.'}</p>
        <button type="button" className="btn btn-accent btn-block sr-cta" onClick={onExit}>Готово</button>
      </div>
    );
  }

  const grade = (g) => {
    const next = schedule(card, g, Date.now());
    setLocal({ ...local, [key]: next });
    onGrade(key, next);
    if (g === 1) setQueue([...queue, key]);
    setShown(false);
    setI(i + 1);
  };

  return (
    <div className="sr-lesson">
      <div className="sr-top">
        <button type="button" className="icon-btn" onClick={onExit} aria-label="Закончить повторение"><i className="fa-solid fa-xmark" /></button>
        <div className="sr-top-main">
          <div className="sr-top-title">Повторение</div>
          <Bar value={i} max={queue.length} className="sr-top-bar" />
        </div>
        <div className="sr-top-count">{i + 1}/{queue.length}</div>
      </div>
      <div className="sr-body">
        <div className="sr-kicker">{kind === 'sr2ru' ? 'Что значит?' : kind === 'ru2sr' ? 'Как по-сербски?' : 'Что слышишь?'}</div>
        {!shown && (
          <div className="sr-front card">
            {kind === 'sr2ru' && <><Sr text={w.sr} size="xl" /><SpeakBtn text={w.sr} size="lg" /></>}
            {kind === 'ru2sr' && <div className="sr-ru-big">{w.ru}</div>}
            {kind === 'listen' && <><SpeakBtn text={w.sr} size="xl" /><SpeakBtn text={w.sr} slow /></>}
            {w.note && /ложн/i.test(w.note) && <span className="chip warn">ложный друг</span>}
          </div>
        )}
        {shown && <WordCard w={w} />}
      </div>
      <div className="sr-foot">
        {!shown ? (
          <button type="button" className="btn btn-accent btn-block sr-cta" onClick={() => setShown(true)}>Показать ответ</button>
        ) : (
          <>
            <div className="hint sr-center">Насколько легко вспомнил?</div>
            <div className="sr-grades">
              {previews.map((g) => (
                <button key={g.g} type="button" className={`sr-grade g${g.g}`} onClick={() => grade(g.g)}>
                  <b>{g.label}</b><span>{dueLabel(g.due)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ReviewCard({ cards, words, onStart }) {
  const due = dueCards(cards).filter((k) => words.has(k)).length;
  const st = memoryStats(cards);
  return (
    <button type="button" className="card sr-review-card" onClick={onStart} disabled={!due}>
      <span className="sr-review-ico"><i className="fa-solid fa-rotate-left" /></span>
      <span className="sr-review-main">
        <b>{due ? `Повторение: ${Math.min(due, LIMIT)} ${due > LIMIT ? `из ${due} ` : ''}ждут` : 'Повторять пока нечего'}</b>
        <span className="hint">В памяти {st.total} · держатся {st.strong} · шатаются {st.shaky}</span>
      </span>
      {due > 0 && <i className="fa-solid fa-chevron-right" />}
    </button>
  );
}
