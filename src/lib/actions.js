// Действия с задачами, которые показывают тост с «Отменить».
import { completeTask, undoComplete, deleteTask, restoreTask } from './db';
import { toast, reportError } from './toast';
import { applyShoppingDone, revertShoppingDone } from './food';

export function completeWithUndo(task) {
  completeTask(task).then((res) => {
    res.done?.catch((e) => reportError(e, 'Не сохранилось'));
    const repeats = task.recurrence && task.recurrence !== 'none';
    const text = res.kind === 'review' ? 'Отправлено на проверку' : repeats ? 'Готово! Следующая уже в списке' : 'Готово!';
    // задача «Покупки» из раздела «Еда»: отмеченное — в холодильник, потом спросим сумму
    const shop = res.kind === 'closed' ? applyShoppingDone(task).catch((e) => { reportError(e, 'Холодильник не обновился'); return null; }) : Promise.resolve(null);
    const undo = () => {
      undoComplete(task, res).catch((e) => reportError(e));
      shop.then((r) => revertShoppingDone(r)).catch((e) => reportError(e));
    };
    toast(text, { ms: 5000, action: { label: 'Отменить', fn: undo } });
  }).catch((e) => reportError(e, 'Не сохранилось'));
}

export function deleteWithUndo(task) {
  deleteTask(task).catch((e) => reportError(e, 'Не удалилось'));
  toast(`Удалено: «${task.title}»`, { ms: 6000, action: { label: 'Отменить', fn: () => restoreTask(task).catch((e) => reportError(e)) } });
}
