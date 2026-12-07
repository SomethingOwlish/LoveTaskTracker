// Озвучка сербского: сначала готовые mp3 (нейроголоса, сгенерированы скриптом
// scripts/serbian-tts.mjs в public/audio/sr), иначе — голос браузера.
import { audioId, toLatin } from './serbian';

let ready = null; // Set готовых id
export function loadAudioIndex() {
  if (!ready) {
    ready = import('../serbian/audio.json')
      .then((m) => new Set(m.default?.ids || m.ids || []))
      .catch(() => new Set());
  }
  return ready;
}

let current = null;
export function stopSpeech() {
  try { current?.pause(); } catch { /* уже остановлен */ }
  current = null;
  try { window.speechSynthesis?.cancel(); } catch { /* нет API */ }
}

// Какой голос браузера: 'sr' | 'hr' (хорватский по латинице) | null
export function browserVoice() {
  const ss = typeof window !== 'undefined' && window.speechSynthesis;
  if (!ss) return { kind: null, voice: null };
  const vs = ss.getVoices() || [];
  const sr = vs.find((v) => /^sr/i.test(v.lang));
  if (sr) return { kind: 'sr', voice: sr };
  const hr = vs.find((v) => /^(hr|bs)/i.test(v.lang));
  if (hr) return { kind: 'hr', voice: hr };
  return { kind: null, voice: null };
}
// голоса в Chrome/Edge приходят асинхронно
export function onVoices(cb) {
  const ss = typeof window !== 'undefined' && window.speechSynthesis;
  if (!ss) return () => {};
  ss.addEventListener?.('voiceschanged', cb);
  return () => ss.removeEventListener?.('voiceschanged', cb);
}

function speakBrowser(text, rate) {
  return new Promise((resolve) => {
    const ss = window.speechSynthesis;
    if (!ss) return resolve(false);
    const { kind, voice } = browserVoice();
    const u = new SpeechSynthesisUtterance(kind === 'hr' ? toLatin(text) : text);
    u.lang = voice?.lang || 'sr-RS';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    ss.speak(u);
  });
}

// Произнести. slow — медленно. Возвращает промис, который завершится после звука.
export async function speak(text, { voice = 'f', slow = false } = {}) {
  if (!text) return false;
  stopSpeech();
  const ids = await loadAudioIndex();
  const id = audioId(text, voice);
  if (ids.has(id)) {
    const a = new Audio(`/audio/sr/${id}.mp3`);
    a.playbackRate = slow ? 0.7 : 1;
    a.preservesPitch = true;
    current = a;
    return new Promise((resolve) => {
      a.onended = () => resolve(true);
      a.onerror = () => speakBrowser(text, slow ? 0.55 : 0.9).then(resolve);
      a.play().catch(() => speakBrowser(text, slow ? 0.55 : 0.9).then(resolve));
    });
  }
  return speakBrowser(text, slow ? 0.55 : 0.9);
}

// Прочитать по очереди (диалог целиком). stop() прерывает.
export function speakAll(items, onLine) {
  let stopped = false;
  (async () => {
    for (let i = 0; i < items.length && !stopped; i++) {
      onLine?.(i);
      await speak(items[i].text, { voice: items[i].voice });
      await new Promise((r) => setTimeout(r, 350));
    }
    if (!stopped) onLine?.(-1);
  })();
  return () => { stopped = true; stopSpeech(); onLine?.(-1); };
}
