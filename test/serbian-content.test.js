import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize, wordKey } from '../src/lib/serbian.js';

// Проверка всех паков: схема, только сербская кириллица, уникальные id.
const dir = join(__dirname, '../src/serbian/packs');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const packs = files.map((f) => ({ file: f, ...JSON.parse(readFileSync(join(dir, f), 'utf8')) }));

const BAD = /[ыэъйщёяюьіїєA-Za-zČĆŠŽĐčćšžđ]/; // русские буквы и латиница в сербском тексте
const SR = /[абвгдђежзијклљмнњопрстћуфхцчџш]/i;
const srOk = (s) => typeof s === 'string' && s.trim() && !BAD.test(s) && SR.test(s);
const GENDERS = /^(м|ж|с|мн|прил|нар|фраза|предл|союз|мест|числ|част|межд|гл\. несв\.|гл\. св\.|гл\. двувид\.|гл\.)$/;

describe('паки сербского', () => {
  it('есть хотя бы один пак', () => expect(packs.length).toBeGreaterThan(0));

  const ids = new Set();
  packs.forEach((p) => {
    describe(p.file, () => {
      it('шапка', () => {
        expect(p.id).toBeTruthy(); expect(p.title).toBeTruthy(); expect(p.level).toBeTruthy();
        expect(Array.isArray(p.modules) && p.modules.length).toBeTruthy();
      });
      it('уроки', () => {
        const errs = [];
        p.modules.forEach((m) => {
          if (!m.id || !m.title || !Array.isArray(m.lessons)) errs.push(`модуль ${m.id}`);
          m.lessons.forEach((l) => {
            const at = `${l.id}`;
            if (ids.has(l.id)) errs.push(`повтор id ${at}`); ids.add(l.id);
            if (!['words', 'rule', 'dialog'].includes(l.type)) errs.push(`тип ${at}`);
            if (!l.title) errs.push(`нет title ${at}`);
            if (l.type === 'words') {
              if (!l.words?.length) errs.push(`пусто ${at}`);
              l.words.forEach((w) => {
                if (!srOk(w.sr)) errs.push(`sr «${w.sr}» ${at}`);
                if (!w.ru) errs.push(`нет ru «${w.sr}» ${at}`);
                if (w.g && !GENDERS.test(w.g)) errs.push(`g «${w.g}» у «${w.sr}» ${at}`);
                if (w.ex && (!Array.isArray(w.ex) || w.ex.length !== 2 || !srOk(w.ex[0]) || !w.ex[1])) errs.push(`ex у «${w.sr}» ${at}`);
                if (w.pair && !srOk(w.pair)) errs.push(`pair у «${w.sr}» ${at}`);
              });
            }
            if (l.type === 'rule') {
              if (!Array.isArray(l.text) || !l.text.length) errs.push(`text ${at}`);
              if (!l.exercises?.length) errs.push(`нет упражнений ${at}`);
              (l.exercises || []).forEach((e, i) => {
                if (!Array.isArray(e.a) || !e.a.length || !e.a.every(srOk)) errs.push(`a #${i} ${at}`);
                if (!srOk(e.q.replace('___', 'а'))) errs.push(`q #${i} ${at}`);
                if (!e.options && !e.q.includes('___')) errs.push(`нет ___ #${i} ${at}`);
                if (e.options && !e.a.every((a) => e.options.some((o) => normalize(o) === normalize(a)))) errs.push(`ответа нет в options #${i} ${at}`);
              });
            }
            if (l.type === 'dialog') {
              if (!l.roles || !l.lines?.length) errs.push(`диалог ${at}`);
              (l.lines || []).forEach((ln, i) => {
                if (!l.roles?.[ln.r]) errs.push(`роль ${ln.r} #${i} ${at}`);
                if (!srOk(ln.sr) || !ln.ru) errs.push(`реплика #${i} ${at}`);
              });
            }
          });
        });
        expect(errs).toEqual([]);
      });
      it('темы для разговора', () => {
        (p.talk || []).forEach((t) => {
          expect(t.topic).toBeTruthy();
          t.q.forEach((q) => { expect(srOk(q.sr), q.sr).toBe(true); expect(q.ru).toBeTruthy(); });
        });
      });
    });
  });

  it('слова внутри пака не повторяются', () => {
    packs.forEach((p) => {
      const seen = new Map();
      const dups = [];
      p.modules.forEach((m) => m.lessons.forEach((l) => (l.words || []).forEach((w) => {
        const k = wordKey(w);
        if (seen.has(k)) dups.push(`${w.sr} (${seen.get(k)} и ${l.id})`); else seen.set(k, l.id);
      })));
      expect(dups, p.file).toEqual([]);
    });
  });
});

describe('указатель по учебникам', () => {
  const books = JSON.parse(readFileSync(join(dir, '../textbooks.json'), 'utf8'));
  const type = new Map(packs.flatMap((p) => p.modules.flatMap((m) => m.lessons.map((l) => [l.id, l.type]))));
  it('ссылки ведут на существующие уроки нужного типа', () => {
    const errs = [];
    books.forEach((b) => b.lessons.forEach((t, i) => {
      const at = `${b.id}-${t.n}`;
      if (t.n !== i + 1 || !t.title) errs.push(`номер или название ${at}`);
      if (!t.words.length) errs.push(`нет слов ${at}`);
      t.rules.forEach((id) => { if (type.get(id) !== 'rule') errs.push(`правило ${id} ${at}`); });
      t.words.forEach((id) => { if (type.get(id) !== 'words') errs.push(`слова ${id} ${at}`); });
      if (new Set([...t.rules, ...t.words]).size !== t.rules.length + t.words.length) errs.push(`повтор ${at}`);
    }));
    expect(errs).toEqual([]);
  });
});
