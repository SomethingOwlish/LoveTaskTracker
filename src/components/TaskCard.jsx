import { useState } from 'react';
import { Avatar } from './Avatar';
import { toDate, fmtDate, quadrant, isClosed, startOfToday, isSameDay } from '../lib/util';
import { recurrenceLabel } from '../lib/recurrence';
import { reopenTask, toggleLike, updateTask } from '../lib/db';
import { completeWithUndo, deleteWithUndo } from '../lib/actions';
import { useSwipe, TRIGGER } from '../lib/useSwipe';
import { reportError } from '../lib/toast';
import { useBulk } from './Bulk';

export function TaskCard({ task, me, userOf, onOpen, projectColors = {}, full = false }) {
  const author = userOf(task.authorUid);
  const assignee = userOf(task.assigneeUid);
  const closed = isClosed(task);
  const dl = toDate(task.deadline);
  const q = quadrant(task.priorityMatrix?.importance ?? 0, task.priorityMatrix?.urgency ?? 0);
  const liked = (task.likes || []).length > 0;
  const canLike = task.assigneeUid !== me.uid; // сердечко ставит только другой партнёр
  const checkTotal = (task.checklist || []).length;
  const checkDone = (task.checklist || []).filter((c) => c.done).length;
  const allDone = checkTotal > 0 && checkDone === checkTotal;
  // задача с чеклистом по нажатию раскрывает пункты — их можно отмечать
  // прямо тут, не открывая редактирование
  const [showList, setShowList] = useState(false);
  const toggleItem = (id) => {
    const next = (task.checklist || []).map((c) => (c.id === id ? { ...c, done: !c.done } : c));
    updateTask(task.id, { checklist: next }).catch((e) => reportError(e, 'Не сохранилось'));
  };
  // режим выбора (пакетное редактирование на компьютере): клик — выбрать
  const bulk = useBulk();
  const selecting = !!bulk?.on;
  const selected = selecting && bulk.has(task.id);
  const onCardClick = () => {
    if (selecting) return bulk.toggle(task.id);
    if (checkTotal > 0) setShowList((v) => !v);
    else onOpen(task);
  };

  const overdue = !closed && dl && dl < startOfToday();
  const dlLabel = dl && (isSameDay(dl, new Date()) ? 'сегодня' : fmtDate(dl));
  const repeats = task.recurrence && task.recurrence !== 'none';

  const onCheck = (e) => {
    e.stopPropagation();
    if (selecting) return bulk.toggle(task.id);
    if (closed) return reopenTask(task).catch((e) => reportError(e));
    if (task.status === 'in_review') return onOpen(task);
    return completeWithUndo(task);
  };

  // свайп вправо — выполнено (или вернуть), влево — удалить; у обоих есть «Отменить»
  const { dx, handlers } = useSwipe({
    onRight: task.status === 'in_review' ? null : () => (closed ? reopenTask(task).catch((e) => reportError(e)) : completeWithUndo(task)),
    onLeft: () => deleteWithUndo(task),
  });
  const armed = Math.abs(dx) >= TRIGGER;

  const checklist = showList && checkTotal > 0 && (
    <div className="task-checklist" onClick={(e) => e.stopPropagation()}>
      {task.checklist.map((c) => (
        <button key={c.id} type="button" className={`cl-item ${c.done ? 'done' : ''}`} onClick={() => toggleItem(c.id)}>
          <span className={`check ${c.done ? 'on' : ''}`}>{c.done ? '✓' : ''}</span>
          <span>{c.text}</span>
        </button>
      ))}
      <button type="button" className="btn btn-sm btn-ghost cl-edit" onClick={() => onOpen(task)}>
        <i className="fa-solid fa-pen" /> Открыть задачу
      </button>
    </div>
  );
  const checkBtn = selecting ? (
    <button className={`check bulk-pick ${selected ? 'on' : ''}`} onClick={onCheck}
      aria-pressed={selected} aria-label={selected ? 'Убрать из выбранных' : 'Выбрать'}>
      {selected ? <i className="fa-solid fa-square-check" /> : ''}
    </button>
  ) : (
    <button
      className={`check ${closed ? 'on' : ''}`}
      onClick={onCheck}
      aria-label={closed ? 'Вернуть в работу' : 'Отметить выполненной'}
    >
      {closed ? '✓' : ''}
    </button>
  );

  // Проект — цветной точкой, партнёр виден только там, где он участвует;
  // у задачи на моей проверке вместо кружка — кто её делал.
  // full (список «Все») — ещё описание, квадрант матрицы и сердечко.
  const toReview = task.status === 'in_review' && task.authorUid === me.uid;
  const forPartner = task.assigneeUid !== me.uid;
  const fromPartner = !forPartner && task.authorUid !== me.uid;

  return (
    <div className={`swipe-wrap ${dx > 0 ? 'to-right' : dx < 0 ? 'to-left' : ''} ${armed ? 'armed' : ''}`}>
      {dx !== 0 && (
        <div className="swipe-bg" aria-hidden="true">
          <span className="swipe-done"><i className={`fa-solid ${closed ? 'fa-rotate-left' : 'fa-check'}`} /> {closed ? 'Вернуть' : 'Готово'}</span>
          <span className="swipe-del">Удалить <i className="fa-solid fa-trash" /></span>
        </div>
      )}
    <div className={`task ${closed ? 'done' : ''} ${dx ? 'dragging' : ''} ${selecting ? 'selecting' : ''} ${selected ? 'selected' : ''}`}
      style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
      {...(selecting ? {} : handlers)}
      onClick={onCardClick}>
      <div className="task-top">
        {toReview && !selecting
          ? <span className="row-who" role="img" aria-label={`Делает: ${assignee?.name || '—'}`}><Avatar email={assignee?.email} avatar={assignee?.avatar} /></span>
          : checkBtn}
        <div className="row-main">
          <h3>{task.title}</h3>
          {full && task.description && <p className="desc">{task.description}</p>}
          <div className="task-meta">
            {task.projectTags?.map((p) => (
              <span key={'p' + p} className="row-proj"><span className="dot" style={{ background: projectColors[p] || 'var(--text-dim)' }} />{p}</span>
            ))}
            {task.tags?.map((t) => <span key={'t' + t}>#{t}</span>)}
            {dl && <span className={overdue ? 'overdue' : ''}><i className="fa-regular fa-clock" /> {dlLabel}</span>}
            {repeats && <span><i className="fa-solid fa-rotate" /> {recurrenceLabel(task.recurrence).toLowerCase()}</span>}
            {checkTotal > 0 && (
              <span className={`cl-toggle ${allDone ? 'all' : ''}`}>
                ☑ {checkDone}/{checkTotal} <i className={`fa-solid fa-chevron-${showList ? 'up' : 'down'}`} />
              </span>
            )}
            {task.link && <span><i className="fa-solid fa-link" /></span>}
            {task.status === 'in_review' && !toReview && <span className="row-review">на проверке</span>}
            {task.needsReview && task.status !== 'in_review' && !closed && <span>с проверкой</span>}
            {full && !closed && !toReview && <span>{q.label.toLowerCase()}</span>}
            {forPartner && !toReview && <span>делает {assignee?.name || '—'}</span>}
          </div>
        </div>
        {toReview && !selecting && (
          <button type="button" className="btn row-check" onClick={(e) => { e.stopPropagation(); onOpen(task); }}>Проверить</button>
        )}
        {full && (canLike ? (
          <button
            className={`like ${liked ? 'on' : ''}`}
            onClick={(e) => { e.stopPropagation(); toggleLike(task, me.uid); }}
            aria-label={liked ? 'Убрать сердечко' : 'Поставить сердечко'}
          >
            {liked ? '♥' : '♡'}
          </button>
        ) : (
          liked && <span className="like on" aria-label="Партнёру нравится">♥</span>
        ))}
        {(fromPartner || (forPartner && !toReview)) && (
          <span className="row-who" role="img" title={forPartner ? `Делает: ${assignee?.name}` : `От: ${author?.name}`}
            aria-label={forPartner ? `Делает: ${assignee?.name}` : `От: ${author?.name}`}>
            <Avatar email={(forPartner ? assignee : author)?.email} avatar={(forPartner ? assignee : author)?.avatar} />
          </span>
        )}
      </div>
      {checklist}
    </div>
    </div>
  );
}
