"""Картинки «Послемирья» — в само приложение, а не с imgur/pinterest.

  python3 scripts/fetch-poslemirye-images.py <путь>/systemsetup/src/content/seeds/poslemirye/data [папка-кэша]

Берёт из forms.json картинку каждой формы ★1–★6 (для ★4–★6 — первая ветка
пробуждения, её статы и стоят в игре), качает оригиналы в кэш (по умолчанию
/tmp/poslemirye-raw; повторный запуск качает только недостающее), ужимает до
240×240 WebP и кладёт в public/game/<вид>_<звезда>.webp. Нужны cwebp и Pillow.
"""
import json, os, sys, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

SIZE = 240
src = sys.argv[1]
raw = sys.argv[2] if len(sys.argv) > 2 else '/tmp/poslemirye-raw'
root = os.path.join(os.path.dirname(__file__), '..')
out_dir = os.path.join(root, 'public', 'game')
os.makedirs(raw, exist_ok=True)
os.makedirs(out_dir, exist_ok=True)

forms = {e['key']: e['values'] for e in json.load(open(os.path.join(src, 'forms.json')))['entries']}
species = json.load(open(os.path.join(root, 'src', 'game', 'species.json')))

jobs = []
for sp in species:
    sid, chain, cur = sp['id'], [], f"{sp['id']}_1"
    while cur and len(chain) < 6:
        chain.append(forms[cur])
        cur = (forms[cur].get('next') or [None])[0]
    assert len(chain) == 6, sid
    for st, v in enumerate(chain, 1):
        jobs.append((f'{sid}_{st}', v['image']))


def get(job):
    key, url = job
    path = os.path.join(raw, key + os.path.splitext(url)[1])
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    data = r.read()
                if not data:
                    raise IOError('пусто')
                open(path, 'wb').write(data)
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 3:
                    return key, f'не скачалось: {e}'
    dst = os.path.join(out_dir, key + '.webp')
    if os.path.exists(dst):
        return key, None
    tmp = os.path.join(raw, key + '.png')
    im = Image.open(path).convert('RGBA')
    side = min(im.size)  # по центру в квадрат
    l, t = (im.width - side) // 2, (im.height - side) // 2
    im.crop((l, t, l + side, t + side)).resize((SIZE, SIZE), Image.LANCZOS).save(tmp + '.small.png')
    subprocess.run(['cwebp', '-quiet', '-q', '80', '-alpha_q', '80', tmp + '.small.png', '-o', dst], check=True)
    os.remove(tmp + '.small.png')
    return key, None


with ThreadPoolExecutor(10) as ex:
    errs = [(k, e) for k, e in ex.map(get, jobs) if e]
for k, e in errs:
    print(k, e)

print(len(jobs) - len(errs), 'из', len(jobs), 'картинок →', os.path.normpath(out_dir))
sys.exit(1 if errs else 0)
