// /api/enka — прокси к профилю Enka.Network (браузер напрямую не может: CORS).
// Только чтение публичного профиля: список игровых аккаунтов и их сохранённые
// билды. Адрес зашит здесь, клиент присылает только ник и хэш аккаунта — так
// воркер нельзя использовать как открытый прокси.

import { verifyFirebaseToken } from './media.js';

const ENKA = 'https://enka.network/api/profile';
const UA = 'LoveTaskTracker/1.0';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

// Enka просит не долбить API: кэшируем ответы на минуту на стороне Cloudflare.
async function enka(path) {
  const r = await fetch(`${ENKA}/${path}`, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    cf: { cacheTtl: 60, cacheEverything: true },
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) return json({ error: 'upstream', status: r.status, message: j?.message || '' }, r.status === 404 ? 404 : 502);
  return j;
}

// Из списка аккаунтов отдаём только то, что нужно для выбора.
function slimHoyos(list) {
  return Object.values(list || {}).map((h) => {
    const p = h.player_info || {};
    return {
      hash: h.hash,
      type: h.hoyo_type,
      uid: h.uid || null,
      region: h.region || '',
      name: p.nickname || p.name || '',
      level: p.level ?? null,
      verified: !!h.verified,
    };
  });
}

// Картинки для «Сохранить карточку картинкой»: у части сайтов нет CORS, и
// браузер не может нарисовать их в canvas. Только эти хосты и папки.
const IMG_OK = [
  /^https:\/\/enka\.network\/ui\//,
  /^https:\/\/cdn\.enka\.network\/avatars\//,
  /^https:\/\/cdn\.prydwen\.gg\/images\//,
  /^https:\/\/gi\.yatta\.moe\/assets\//,
];
async function image(src) {
  let u;
  try { u = new URL(src); } catch { return json({ error: 'bad_image' }, 400); }
  const clean = `${u.origin}${u.pathname}`;
  if (u.username || u.password || u.pathname.includes('..') || !IMG_OK.some((re) => re.test(clean))) return json({ error: 'bad_image' }, 400);
  const r = await fetch(clean + u.search, { headers: { 'user-agent': UA }, cf: { cacheTtl: 86400, cacheEverything: true } });
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) return json({ error: `upstream_${r.status}` }, 502);
  return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=86400' } });
}

export async function handleEnka(request) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!(await verifyFirebaseToken(token))) return json({ error: 'unauthorized' }, 401);
  const body = await request.json().catch(() => null);
  if (body?.img) return image(String(body.img));
  const user = String(body?.user || '').trim();
  const hash = String(body?.hash || '').trim();
  if (!/^[\w.-]{1,40}$/.test(user) || (hash && !/^[\w-]{1,20}$/.test(hash))) return json({ error: 'bad_request' }, 400);

  if (!hash) {
    const r = await enka(`${encodeURIComponent(user)}/hoyos/`);
    return r instanceof Response ? r : json({ hoyos: slimHoyos(r) });
  }
  const r = await enka(`${encodeURIComponent(user)}/hoyos/${encodeURIComponent(hash)}/builds/`);
  return r instanceof Response ? r : json({ builds: r });
}
