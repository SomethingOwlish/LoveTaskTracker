/* Форма документа задачи — общая для приложения и расширения Chrome.
   Приложение пишет через firebase/firestore, расширение — через
   firebase/firestore/lite. Классы Timestamp у них разные, поэтому
   serverTimestamp и Timestamp передаются снаружи. */

// Срок по умолчанию для новой задачи без срока — конец сегодняшнего дня.
export function defaultDeadline(now = new Date()) {
  const d = new Date(now);
  d.setHours(23, 59, 0, 0);
  return d;
}

export function buildTaskDoc(data, { serverTimestamp, Timestamp }) {
  const assigneeUid = data.assigneeUid || data.authorUid;
  return {
    title: data.title?.trim() || 'Без названия',
    description: data.description || '',
    authorUid: data.authorUid,
    assigneeUid,
    status: 'open',
    needsReview: !!data.needsReview,
    priorityMatrix: { importance: data.importance ?? 0, urgency: data.urgency ?? 0 },
    deadline: Timestamp.fromDate(data.deadline ? new Date(data.deadline) : defaultDeadline()),
    estimateMin: data.estimateMin ?? null,
    actualMin: data.actualMin ?? null,
    tags: data.tags || [],
    projectTags: data.projectTags || [],
    link: data.link || null,
    checklist: data.checklist || [],
    recurrence: data.recurrence || 'none',
    // фиксированная награда в монетах (задача «Покупки» — 5, а не по монете за пункт)
    ...(data.reward != null ? { reward: data.reward } : {}),
    likes: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  };
}

// Уведомление исполнителю, если задачу поставил другой. null — уведомлять некого.
export function assignedNotification(taskId, taskDoc) {
  if (!taskDoc.assigneeUid || taskDoc.assigneeUid === taskDoc.authorUid) return null;
  return { type: 'assigned', taskId, taskTitle: taskDoc.title, actorUid: taskDoc.authorUid, recipientUid: taskDoc.assigneeUid };
}
