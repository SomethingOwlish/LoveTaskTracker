// Разбор задач для экрана «Сегодня».
import { isActive, isClosed, toDate, startOfToday } from './util';

// scope: 'mine' — только мои, 'all' — наши общие.
// «Ждут твоей проверки» показываем при любом scope: такую задачу делает партнёр,
// но следующий шаг за мной, как за автором.
export function groupToday(tasks, { uid, scope = 'mine' }) {
  const t0 = startOfToday();
  const t1 = new Date(t0); t1.setDate(t1.getDate() + 1);
  const r = { overdue: [], today: [], review: [], done: [] };
  tasks.forEach((t) => {
    if (t.status === 'in_review' && t.authorUid === uid) return r.review.push(t);
    if (scope !== 'all' && t.assigneeUid !== uid) return;
    if (isActive(t)) {
      const dl = toDate(t.deadline);
      if (dl && dl < t0) r.overdue.push(t);
      else if (dl && dl < t1) r.today.push(t);
    } else if (isClosed(t)) {
      const c = toDate(t.completedAt);
      if (!c || c >= t0) r.done.push(t); // !c — только что закрыли, сервер ещё не ответил
    }
  });
  const byDl = (a, b) => (toDate(a.deadline) || 0) - (toDate(b.deadline) || 0);
  r.overdue.sort(byDl); r.today.sort(byDl);
  return r;
}
