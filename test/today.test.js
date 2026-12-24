import { describe, it, expect } from 'vitest';
import { groupToday } from '../src/lib/today.js';

const day = (d, h = 12) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x; };
const task = (id, o = {}) => ({ id, status: 'open', authorUid: 'me', assigneeUid: 'me', deadline: day(0), completedAt: null, ...o });
const ids = (l) => l.map((t) => t.id);

describe('groupToday', () => {
  it('задача партнёра, ждущая моей проверки, видна и в «Мои», и в «Наши»', () => {
    const tasks = [task('r', { status: 'in_review', assigneeUid: 'p', deadline: null })];
    expect(ids(groupToday(tasks, { uid: 'me', scope: 'mine' }).review)).toEqual(['r']);
    expect(ids(groupToday(tasks, { uid: 'me', scope: 'all' }).review)).toEqual(['r']);
  });
  it('моя задача, которую проверяет партнёр, не попадает в мои проверки', () => {
    const r = groupToday([task('x', { status: 'in_review', authorUid: 'p' })], { uid: 'me' });
    expect(r.review).toEqual([]);
    expect(ids(r.today)).toEqual(['x']);
  });
  it('остальные задачи партнёра видны только в «Наши»', () => {
    const tasks = [task('p', { assigneeUid: 'p' }), task('m')];
    expect(ids(groupToday(tasks, { uid: 'me' }).today)).toEqual(['m']);
    expect(ids(groupToday(tasks, { uid: 'me', scope: 'all' }).today)).toEqual(['p', 'm']);
  });
  it('раскладывает по срокам и берёт сделанное только за сегодня', () => {
    const r = groupToday([
      task('o1', { deadline: day(-1) }), task('o2', { deadline: day(-3) }), task('later', { deadline: day(2) }), task('none', { deadline: null }),
      task('d', { status: 'done', completedAt: day(0) }), task('old', { status: 'approved', completedAt: day(-1) }), task('fresh', { status: 'done' }),
    ], { uid: 'me' });
    expect(ids(r.overdue)).toEqual(['o2', 'o1']);
    expect(r.today).toEqual([]);
    expect(ids(r.done)).toEqual(['d', 'fresh']);
  });
});
