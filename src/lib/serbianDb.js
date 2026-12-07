// Firestore для «Сербского». У каждого свой прогресс (читать можно обоим):
//  • srProgress/{email} — баллы, серия, пройденные уроки, просмотренные видео, свои видео;
//  • srCards/{email} — интервальное повторение: cards.{ключ слова} = { due, ivl, ease, reps, lapses }.
import { db } from '../firebase';
import { doc, onSnapshot, setDoc, serverTimestamp, increment } from 'firebase/firestore';
import { reportError } from './toast';
import { addActivity } from './serbian';

const progRef = (uid) => doc(db, 'srProgress', uid);
const cardsRef = (uid) => doc(db, 'srCards', uid);

export function subscribeProgress(uid, cb) {
  return onSnapshot(progRef(uid), (s) => cb(s.exists() ? s.data() : {}), (e) => { reportError(e); cb({}); });
}
export function subscribeCards(uid, cb) {
  return onSnapshot(cardsRef(uid), (s) => cb(s.exists() ? s.data().cards || {} : {}), (e) => { reportError(e); cb({}); });
}

// Начислить баллы (и отметить урок/видео/разговор). progress — текущее состояние из подписки.
export function award(uid, progress, pts, extra = {}) {
  const next = addActivity(progress, pts);
  const data = {
    uid, points: next.points, streak: next.streak, lastDay: next.lastDay, freezeAt: next.freezeAt ?? null,
    today: next.today, updatedAt: serverTimestamp(),
    // баллы по дням — игра берёт сумму за неделю (10 баллов = 1 монета)
    days: { [next.lastDay]: increment(pts) },
  };
  if (extra.lesson) data.done = { [extra.lesson.id]: { at: Date.now(), pts, mistakes: extra.lesson.mistakes ?? 0 } };
  if (extra.video) data.videos = { [extra.video]: Date.now() };
  if (extra.drill) data.drillDay = next.lastDay;
  if (extra.talk) data.talks = { [extra.talk]: next.lastDay };
  return setDoc(progRef(uid), data, { merge: true }).catch(reportError);
}

export function saveSettings(uid, patch) {
  return setDoc(progRef(uid), { uid, ...patch }, { merge: true }).catch(reportError);
}

// Записать несколько карточек разом.
// setDoc с merge сливает вложенные карты — ключи (сербские слова) могут быть любыми.
export function saveCards(uid, entries) {
  if (!entries.length) return Promise.resolve();
  return setDoc(cardsRef(uid), { uid, cards: Object.fromEntries(entries) }, { merge: true }).catch(reportError);
}
