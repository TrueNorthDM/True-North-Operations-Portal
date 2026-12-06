#!/bin/zsh
# The System manual search's thumbnails (owner, 6 December 2026): one small
# picture for each guide step that has one, taken from the pages on staging.
# Run after the manual's pictures change, then commit public/manual/thumbs.
#
#   1. Regenerate the index first: node node_modules/vitest/vitest.mjs run src/lib/manual/search-index.test.tsx
#   2. Sign the Ego Browser in to staging as an Admin (the Admin guides have pictures):
#      ~/.local/video-tools/egologin.sh morgan.hale@goodnewsadvocates.org <space id>
#   3. scripts/manual-thumbs.sh <space id>
set -e
SPACE=$1
ROOT=${0:A:h:h}
RAW=$(mktemp -d)
LIST=$(python3 - "$ROOT" <<'PY'
import json, re, sys
root = sys.argv[1]
reg = open(f'{root}/src/lib/manual/registry.ts').read()
tab = {m.group(2): 'guides' for m in re.finditer(r"g\('([^']+)', '([^']+)'", reg)}
tab.update({m.group(1): m.group(2) for m in re.finditer(r"slug: '([^']+)', tab: '(\w+)'", reg)})
need = {}
for c in json.load(open(f'{root}/src/lib/manual/search-index.json')):
    if 'p' in c: need.setdefault(c['slug'], set()).add(c['p'])
print(json.dumps([{'slug': s, 'tab': tab[s], 'ps': sorted(v)} for s, v in need.items()]))
PY
)
ego-browser nodejs <<JS
const task = await taskSpace($SPACE);
const page = (await task.pages())[0];
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
let done = 0;
for (const it of $LIST) {
  await page.goto('https://staging.truenorthportal.online/manual/' + it.tab + '/' + it.slug);
  await page.waitForTimeout(2500);
  for (const p of it.ps) {
    const r = await page.evaluate((p) => {
      const f = [...document.querySelectorAll('article figure')].filter(f => f.querySelector('[inert]'))[p - 1];
      if (!f) return null;
      const box = f.firstElementChild; box.scrollIntoView({ block: 'center' });
      const b = box.getBoundingClientRect();
      return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: Math.min(b.height, b.width * 0.6) };
    }, p);
    if (!r) continue;
    await page.waitForTimeout(500);
    await page.screenshot({ path: '$RAW/' + it.slug + '-' + p + '.png', clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
    done++;
  }
}
await page.cdp('Emulation.clearDeviceMetricsOverride', {});
console.log('captured', done);
JS
mkdir -p "$ROOT/public/manual/thumbs"
for f in "$RAW"/*.png; do sips -s format jpeg -s formatOptions 72 --resampleWidth 480 "$f" --out "$ROOT/public/manual/thumbs/$(basename "$f" .png).jpg" >/dev/null; done
rm -rf "$RAW"
