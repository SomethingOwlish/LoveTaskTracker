import { useEffect, useRef } from 'react';

// Шапка экрана — одна на всё приложение: название (или дата), подпись под ним,
// справа — то, что нужно экрану, и колокольчик.
export function ScreenHead({ title, sub, onBack, backLabel = 'Назад', named = false, children }) {
  return (
    <div className="screen-head">
      {onBack && (
        <button type="button" className="screen-back" onClick={onBack} aria-label={backLabel}><i className="fa-solid fa-arrow-left" /></button>
      )}
      <div className="screen-when">
        <h1 className={`screen-title ${named ? 'named' : ''}`}>{title}</h1>
        {sub && <div className="screen-sub">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

// Вкладки раздела строкой с подчёркиванием. Если не помещаются — прокручиваются,
// выбранная всегда на виду. Переключатели внутри экрана — Seg.
export function Tabs({ value, onChange, options, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const box = ref.current;
    const on = box?.querySelector('.on');
    if (!on || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [value]);
  return (
    <div className={`tabs ${className}`} ref={ref}>
      {options.map(([k, l]) => (
        <button key={k} type="button" className={value === k ? 'on' : ''} aria-current={value === k ? 'true' : undefined} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}
