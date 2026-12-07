import { useMemo, useState } from 'react';
import { normalize, normRu, toLatin, newCard, embedUrl, parseYouTube, POINTS, dayKeyOf } from '../../lib/serbian';
import { Sheet } from '../Sheet';
import { Sr, SpeakBtn, WordCard } from './parts';
import VIDEOS from '../../serbian/videos.json';

const SHOW = 80;

/* ---------- Словарь ---------- */

export function Dictionary({ words, cards, packs, onAdd }) {
  const [q, setQ] = useState('');
  const [pack, setPack] = useState('all');
  const [state, setState] = useState('all');
  const [open, setOpen] = useState(null);
  const list = useMemo(() => {
    const n = normalize(q);
    const r = normRu(q);
    return [...words.values()].filter((w) => {
      if (pack !== 'all' && w.pack !== pack) return false;
      const c = cards[w.key];
      if (state === 'new' && c) return false;
      if (state === 'learning' && !(c && c.ivl < 21)) return false;
      if (state === 'known' && !(c && c.ivl >= 21)) return false;
      if (!q.trim()) return true;
      return w.key.includes(n) || normRu(w.ru).includes(r);
    });
  }, [words, cards, q, pack, state]);

  return (
    <div className="sr-dict">
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)}
        placeholder="Поиск: кафа, kafa или кофе" aria-label="Поиск по словарю" />
      <div className="chips sr-chips">
        <button type="button" className={`pill ${pack === 'all' ? 'on' : ''}`} onClick={() => setPack('all')}>Все паки</button>
        {packs.map((p) => <button key={p.id} type="button" className={`pill ${pack === p.id ? 'on' : ''}`} onClick={() => setPack(p.id)}>{p.title}</button>)}
      </div>
      <div className="chips sr-chips">
        {[['all', 'Все'], ['new', 'Новые'], ['learning', 'Учу'], ['known', 'Знаю']].map(([k, l]) => (
          <button key={k} type="button" className={`pill ${state === k ? 'on' : ''}`} onClick={() => setState(k)}>{l}</button>
        ))}
      </div>
      <div className="hint">{list.length} слов{list.length > SHOW ? ` · показаны первые ${SHOW}` : ''}</div>
      <div className="sr-dict-list">
        {list.slice(0, SHOW).map((w) => {
          const c = cards[w.key];
          return (
            <div key={w.key} className="sr-dict-row" onClick={() => setOpen(w)} role="button" tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') setOpen(w); }}>
              <SpeakBtn text={w.sr} size="sm" />
              <div className="sr-dict-main">
                <span className="sr-dict-sr">{w.sr} <span className="sr-lat">{toLatin(w.sr)}</span></span>
                <span className="hint">{w.ru}</span>
              </div>
              <span className={`sr-dot ${!c ? '' : c.ivl >= 21 ? 'known' : 'learning'}`} title={!c ? 'новое' : c.ivl >= 21 ? 'знаю' : 'учу'} />
            </div>
          );
        })}
      </div>
      {open && (
        <Sheet title="Слово" onClose={() => setOpen(null)}
          footer={!cards[open.key] && (
            <button type="button" className="btn btn-accent" onClick={() => { onAdd(open.key, newCard()); setOpen(null); }}>В повторение</button>
          )}>
          <WordCard w={open} />
        </Sheet>
      )}
    </div>
  );
}

/* ---------- Видео ---------- */

export function Videos({ progress, onWatched, onSaveMine }) {
  const [open, setOpen] = useState(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const mine = progress.myVideos || [];
  const watched = progress.videos || {};
  const all = [...VIDEOS, ...mine.map((m) => ({ ...m, mine: true }))];
  const parsed = parseYouTube(url);

  const add = () => {
    if (!parsed) return;
    const v = { id: `my-${parsed.id}`, kind: parsed.kind, yt: parsed.id, title: title.trim() || 'Моё видео', lang: '', level: '', topic: 'Добавлено вами' };
    onSaveMine([...mine.filter((m) => m.id !== v.id), v]);
    setUrl(''); setTitle('');
  };
  return (
    <div className="sr-videos">
      <p className="hint">Видео на русском под программу. Посмотрел — +{POINTS.video} баллов (один раз за видео).</p>
      {all.map((v) => (
        <button key={v.id} type="button" className="card sr-video" onClick={() => setOpen(v)}>
          {v.kind === 'playlist'
            ? <span className="sr-thumb ph"><i className="fa-solid fa-list" /></span>
            : <img src={`https://i.ytimg.com/vi/${v.yt}/mqdefault.jpg`} alt="" className="sr-thumb" loading="lazy"
                onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />}
          <span className="sr-video-main">
            <b>{v.title}</b>
            <span className="hint">{[v.kind === 'playlist' ? 'плейлист' : 'видео', v.lang === 'ru' ? 'на русском' : '', v.level, v.topic].filter(Boolean).join(' · ')}</span>
          </span>
          {watched[v.id] ? <i className="fa-solid fa-circle-check sr-ok" aria-label="просмотрено" /> : <i className="fa-solid fa-play" />}
        </button>
      ))}
      <div className="section-title">Добавить своё видео</div>
      <div className="card sr-add-video">
        <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Ссылка на YouTube (видео или плейлист)" aria-label="Ссылка на YouTube" />
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название (необязательно)" aria-label="Название видео" />
        <button type="button" className="btn btn-accent" disabled={!parsed} onClick={add}>Добавить</button>
      </div>
      {open && (
        <Sheet title={open.title} onClose={() => setOpen(null)}
          footer={(
            <>
              {open.mine && <button type="button" className="btn" onClick={() => { onSaveMine(mine.filter((m) => m.id !== open.id)); setOpen(null); }}>Убрать</button>}
              <button type="button" className="btn btn-accent" disabled={!!watched[open.id]} onClick={() => { onWatched(open.id); setOpen(null); }}>
                {watched[open.id] ? 'Уже просмотрено' : `Посмотрел · +${POINTS.video}`}
              </button>
            </>
          )}>
          <div className="sr-frame">
            <iframe src={embedUrl({ kind: open.kind, id: open.yt })} title={open.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          </div>
          {open.note && <p className="hint">{open.note}</p>}
        </Sheet>
      )}
    </div>
  );
}

/* ---------- Вдвоём: разговорные темы ---------- */

export function Talk({ packs, progress, onTalked }) {
  const topics = useMemo(() => packs.flatMap((p) => (p.talk || []).map((t, k) => ({ ...t, id: `${p.id}-${k}`, pack: p.title }))), [packs]);
  const [open, setOpen] = useState(null);
  const [ru, setRu] = useState(false);
  const today = dayKeyOf();
  const talks = progress.talks || {};
  return (
    <div className="sr-talk">
      <p className="hint">Выберите тему и задавайте друг другу вопросы по-сербски. Отвечайте полными фразами. После разговора — «Поговорили», +15 баллов каждому (раз в день за тему).</p>
      {topics.map((t) => (
        <button key={t.id} type="button" className="card sr-topic" onClick={() => setOpen(t)}>
          <span className="sr-video-main"><b>{t.topic}</b><span className="hint">{t.pack} · {t.q.length} вопросов</span></span>
          {talks[t.id] === today ? <i className="fa-solid fa-circle-check sr-ok" aria-label="сегодня уже говорили" /> : <i className="fa-solid fa-comments" />}
        </button>
      ))}
      {!topics.length && <div className="empty">Темы появятся вместе с паками.</div>}
      {open && (
        <Sheet title={open.topic} onClose={() => setOpen(null)}
          footer={(
            <>
              <button type="button" className={`btn ${ru ? 'btn-accent' : ''}`} onClick={() => setRu(!ru)}>Перевод</button>
              <button type="button" className="btn btn-accent" disabled={talks[open.id] === today} onClick={() => { onTalked(open.id); setOpen(null); }}>
                {talks[open.id] === today ? 'Сегодня уже' : 'Поговорили · +15'}
              </button>
            </>
          )}>
          <div className="sr-talk-list">
            {open.q.map((q, k) => (
              <div key={k} className="sr-talk-q">
                <SpeakBtn text={q.sr} size="sm" />
                <div><Sr text={q.sr} size="sm" />{ru && <div className="sr-ex-ru">{q.ru}</div>}</div>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
