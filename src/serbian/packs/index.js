// Паки курса по порядку. Каждый JSON грузится отдельным файлом при открытии раздела.
// Новый пак: положить JSON рядом (схема — ../README.md) и добавить строку сюда.
const FILES = import.meta.glob('./*.json');

export const PACKS = [
  { id: 'a1', short: 'A1', title: 'A1 · Основа' },
  { id: 'life', short: 'Сербия', title: 'Жизнь в Сербии' },
  { id: 'a2', short: 'A2', title: 'A2 · Уверенный быт' },
  { id: 'b1', short: 'B1', title: 'B1 · Свободнее' },
  { id: 'b2', short: 'B2', title: 'B2 · Свободно' },
];

export async function loadPacks() {
  const res = await Promise.all(PACKS.map((p) => {
    const load = FILES[`./${p.id}.json`];
    return load ? load().then((m) => m.default || m).catch(() => null) : null;
  }));
  return res.filter(Boolean);
}
// Паки из списка, файлов которых ещё нет — в интерфейсе «скоро».
export const COMING = PACKS.filter((p) => !FILES[`./${p.id}.json`]);
