#!/usr/bin/env node
// Озвучка курса сербского нейроголосами Azure (бесплатный тариф F0: 0,5 млн символов в месяц).
//
//   AZURE_SPEECH_KEY=… AZURE_SPEECH_REGION=westeurope node scripts/serbian-tts.mjs
//   node scripts/serbian-tts.mjs --dry     — только посчитать, сколько символов и файлов
//
// Кладёт mp3 в public/audio/sr/<id>.mp3 и обновляет src/serbian/audio.json (список готовых).
// Можно прерывать и запускать снова — готовые файлы пропускаются. На F0 лимит
// ~20 запросов в минуту, поэтому по умолчанию пауза 3,2 с между запросами (--delay=мс).
// Сколько символов отправить за запуск, ограничивает --max-chars (по умолчанию 450 000).
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audioItems } from '../src/lib/serbian.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const packsDir = join(root, 'src/serbian/packs');
const outDir = join(root, 'public/audio/sr');
const indexFile = join(root, 'src/serbian/audio.json');

const arg = (name, def) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}`));
  if (!a) return def;
  const [, v] = a.split('=');
  return v === undefined ? true : v;
};
const DRY = arg('dry', false);
const DELAY = Number(arg('delay', 3200));
const MAX_CHARS = Number(arg('max-chars', 450000));

const index = JSON.parse(readFileSync(indexFile, 'utf8'));
const VOICES = index.voices || { f: 'sr-RS-SophieNeural', m: 'sr-RS-NicholasNeural' };

const packs = readdirSync(packsDir).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(packsDir, f), 'utf8')));
const items = audioItems(packs);
mkdirSync(outDir, { recursive: true });
const done = new Set([...items.keys()].filter((id) => existsSync(join(outDir, `${id}.mp3`))));
const todo = [...items.entries()].filter(([id]) => !done.has(id));
const chars = todo.reduce((n, [, it]) => n + it.text.length, 0);

console.log(`Фраз всего: ${items.size}, готово: ${done.size}, осталось: ${todo.length} (${chars} символов).`);
const saveIndex = () => {
  const ids = [...items.keys()].filter((id) => done.has(id)).sort();
  writeFileSync(indexFile, JSON.stringify({ voices: VOICES, ids }) + '\n');
};
if (DRY) { saveIndex(); process.exit(0); }

const KEY = process.env.AZURE_SPEECH_KEY;
const REGION = process.env.AZURE_SPEECH_REGION || 'westeurope';
if (!KEY) {
  console.error('Нет AZURE_SPEECH_KEY. Создайте ресурс Speech (тариф F0 — бесплатный) на portal.azure.com и передайте ключ и регион.');
  process.exit(1);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function synth(text, voice) {
  const ssml = `<speak version="1.0" xml:lang="sr-RS"><voice name="${VOICES[voice]}"><prosody rate="-8%">${esc(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-16khz-32kbitrate-mono-mp3',
      'User-Agent': 'serbian-course-tts',
    },
    body: ssml,
  });
  if (res.status === 429) return 'retry';
  if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => '')}`);
  return Buffer.from(await res.arrayBuffer());
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sent = 0;
let n = 0;
for (const [id, it] of todo) {
  if (sent + it.text.length > MAX_CHARS) { console.log(`Достигнут лимит --max-chars=${MAX_CHARS}. Остальное — в следующий запуск.`); break; }
  let buf;
  for (let attempt = 0; attempt < 5; attempt++) {
    buf = await synth(it.text, it.voice);
    if (buf !== 'retry') break;
    await sleep(15000);
  }
  if (buf === 'retry') { console.error('Слишком много запросов — попробуйте позже.'); break; }
  writeFileSync(join(outDir, `${id}.mp3`), buf);
  done.add(id);
  sent += it.text.length;
  if (++n % 25 === 0) { saveIndex(); console.log(`… ${n}/${todo.length}`); }
  await sleep(DELAY);
}
saveIndex();
console.log(`Готово: ${n} файлов, ${sent} символов. Индекс: src/serbian/audio.json`);
