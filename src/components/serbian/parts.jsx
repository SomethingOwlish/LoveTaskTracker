import { useEffect, useState } from 'react';
import { toLatin } from '../../lib/serbian';
import { speak } from '../../lib/tts';
import { loadPref, savePref } from '../Sheet';

// Автоозвучка новых слов и заданий «на слух» — настройка на устройстве.
export function useAutoplay() {
  const [on, setOn] = useState(() => loadPref('srAutoplay', true));
  return [on, (v) => { setOn(v); savePref('srAutoplay', v); }];
}

// Сербский текст обеими азбуками: кириллица крупно, латиница под ней.
export function Sr({ text, size = 'md', inline = false, className = '' }) {
  if (!text) return null;
  if (inline) return <span className={`sr-inline ${className}`}>{text} <span className="sr-lat">· {toLatin(text)}</span></span>;
  return (
    <span className={`sr-pair sr-${size} ${className}`}>
      <span className="sr-cyr" lang="sr-Cyrl">{text}</span>
      <span className="sr-lat" lang="sr-Latn">{toLatin(text)}</span>
    </span>
  );
}

export function SpeakBtn({ text, voice = 'f', size = 'md', slow = false, label }) {
  const [busy, setBusy] = useState(false);
  const go = (e) => {
    e?.stopPropagation();
    setBusy(true);
    speak(text, { voice, slow }).finally(() => setBusy(false));
  };
  return (
    <button type="button" className={`sr-speak sr-speak-${size} ${busy ? 'busy' : ''} ${slow ? 'slow' : ''}`} onClick={go}
      aria-label={label || (slow ? 'Произнести медленно' : 'Произнести')}>
      <i className={slow ? 'fa-solid fa-gauge-simple' : 'fa-solid fa-volume-high'} />
    </button>
  );
}

// Сыграть текст при появлении (если включена автоозвучка).
export function useSpeakOnShow(text, enabled, deps = []) {
  useEffect(() => {
    if (!enabled || !text) return;
    const t = setTimeout(() => speak(text), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, text, ...deps]);
}

// Карточка слова: обе азбуки, ударение, озвучка, перевод, пример.
export function WordCard({ w, showRu = true }) {
  return (
    <div className="sr-word card">
      {w.g && <div className="sr-g">{w.g}{w.pair ? <> · пара: <Sr text={w.pair} inline /></> : null}</div>}
      <Sr text={w.sr} size="xl" />
      {w.stress && <div className="sr-stress">[{w.stress}]</div>}
      <div className="sr-speak-row">
        <SpeakBtn text={w.sr} size="lg" />
        <SpeakBtn text={w.sr} size="lg" slow />
      </div>
      {showRu && <div className="sr-ru-big">{w.ru}</div>}
      {w.ex && (
        <div className="sr-ex">
          <SpeakBtn text={w.ex[0]} size="sm" />
          <div>
            <Sr text={w.ex[0]} size="sm" />
            <div className="sr-ex-ru">{w.ex[1]}</div>
          </div>
        </div>
      )}
      {w.note && <div className="sr-note"><i className="fa-solid fa-lightbulb" /> {w.note}</div>}
    </div>
  );
}

// Варианты ответа. status: null | 'ok' | 'wrong'; right — верный вариант.
export function Options({ options, picked, right, checked, onPick, serbian = false }) {
  return (
    <div className="sr-options">
      {options.map((o) => {
        const cls = checked ? (o === right ? 'ok' : o === picked ? 'wrong' : '') : (o === picked ? 'picked' : '');
        return (
          <button key={o} type="button" className={`sr-opt ${cls}`} disabled={checked} onClick={() => onPick(o)}>
            {serbian ? <Sr text={o} size="sm" /> : o}
          </button>
        );
      })}
    </div>
  );
}

export function Feedback({ status, title, children }) {
  if (!status) return null;
  return (
    <div className={`sr-fb sr-fb-${status}`} role="status">
      <b>{title || (status === 'ok' ? 'Верно!' : status === 'almost' ? 'Почти верно' : 'Не совсем')}</b>
      {children && <div className="sr-fb-body">{children}</div>}
    </div>
  );
}

export function Bar({ value, max, className = '' }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className={`progress ${className}`}><span style={{ width: `${pct}%` }} /></div>;
}
