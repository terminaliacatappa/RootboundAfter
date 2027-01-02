import {chromium} from '/tmp/pw-ra12c/node_modules/playwright/index.mjs';
import {mkdirSync, writeFileSync} from 'node:fs';

const viewport = process.argv.includes('--375') ? [375, 667] : [390, 844];
const slot = `cache${Date.now().toString(36)}`;
mkdirSync('/opt/cursor/artifacts/ra12c', {recursive: true});

const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(`http://127.0.0.1:8000/review/ra-12b/?baseline=1&slot=${slot}&seed=ra-08`, {waitUntil: 'networkidle'});
await page.locator('#begin').click();
await page.waitForTimeout(280);

const snap = () => page.evaluate(() => {
  const s = window.__ra08.state;
  return {
    mode: s.mode,
    cacheTaken: s.cacheTaken || null,
    packs: s.packs.map(k => ({id: k.id, load: k.load, cargo: k.cargo.map(c => c.id)})),
    broken: s.breakables.filter(b => b.broken).map(b => b.id).sort(),
    collected: s.breakables.filter(b => b.collected).map(b => b.id).sort(),
    cleared: s.groups.filter(g => g.cleared).map(g => g.id).sort(),
    nodes: s.nodes.map(n => n.id).sort(),
    hp: s.party.map(a => a.hp),
    focus: s.party.map(a => a.focus),
    x: window.__ra08.p.x,
    y: window.__ra08.p.y,
    interact: !document.getElementById('interact').hidden,
    place: document.getElementById('place').textContent,
  };
});

async function release() {
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftLeft']) await page.keyboard.up(key);
}

async function settleChoices() {
  for (let i = 0; i < 6; i++) {
    if (await page.locator('#choices').isVisible()) {
      await page.locator('#choices button').first().click();
      await page.waitForTimeout(120);
    } else break;
  }
}

async function fight(ms = 28000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    await settleChoices();
    const info = await page.evaluate(() => {
      const s = window.__ra08.state, p = window.__ra08.p;
      const foes = (s.arena?.enemies || []).filter(e => e.hp > 0);
      const e = foes.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      return {mode: s.mode, x: p.x, y: p.y, ex: e?.x, ey: e?.y, hp: p.hp, focus: p.focus, dodge: !!s.dodge};
    });
    if (info.mode !== 'combat') { await release(); await settleChoices(); return info; }
    await release();
    if (info.ex != null) {
      const dx = info.ex - info.x, dy = info.ey - info.y;
      if (Math.abs(dx) > 10) await page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
      if (Math.abs(dy) > 10) await page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    await page.locator('#attack').click({force: true}).catch(() => page.keyboard.press('Space'));
    if (info.focus >= 2) await page.locator('#skill').click({force: true}).catch(() => page.keyboard.press('KeyF'));
    if (info.hp < 16) await page.locator('#dodge').click({force: true}).catch(() => page.keyboard.press('KeyG'));
    await page.waitForTimeout(80);
  }
  await release();
  return snap();
}

async function go(tx, ty, ms = 12000) {
  const start = Date.now();
  let last = null, stuck = 0;
  while (Date.now() - start < ms) {
    await settleChoices();
    const p = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    if (p.mode === 'combat') { await release(); await fight(); continue; }
    if (Math.hypot(tx - p.x, ty - p.y) < 22) { await release(); return p; }
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) stuck++; else stuck = 0;
    last = p;
    await release();
    const dx = tx - p.x, dy = ty - p.y;
    if (stuck > 7) {
      const dirs = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
      await page.keyboard.down(dirs[stuck % 4]);
      await page.waitForTimeout(180);
      await release();
    }
    await page.keyboard.down('ShiftLeft');
    if (Math.abs(dx) > 8) await page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
    if (Math.abs(dy) > 8) await page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    await page.waitForTimeout(70);
  }
  await release();
  return page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
}

async function walkHall(id, reverse = false) {
  const hall = await page.evaluate(hid => window.__ra08.state.layout.halls.find(h => h.id === hid), id);
  const points = reverse ? [...hall.points].reverse() : hall.points;
  for (const [x, y] of points) await go(x, y, 14000);
}

const layout = await page.evaluate(() => window.__ra08.state.layout);
const basinWest = layout.rooms.find(r => r.id === 'basin').x < 660;
const outbound = basinWest
  ? ['trailhead-shelter', 'shelter-pump', 'pump-basin']
  : ['trailhead-yard', 'yard-bunker', 'bunker-lookout', 'lookout-basin'];

const crate = layout.breakables.find(b => b.id === (basinWest ? 'crate-shelter-pump' : 'crate-yard-bunker'));
for (const id of outbound) {
  await walkHall(id);
  if (!crate || id !== outbound[1]) continue;
  await go(crate.x - 28, crate.y + 4, 10000);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(80);
  await page.keyboard.up('ArrowRight');
  for (let i = 0; i < 8; i++) {
    await page.locator('#attack').click({force: true}).catch(() => page.keyboard.press('Space'));
    await page.waitForTimeout(200);
  }
  const load = await page.evaluate(() => window.__ra08.state.packs.find(k => k.id === window.__ra08.state.playerId).load);
  if (load >= 3) await page.locator('.member').nth(1).click();
  await go(crate.x, crate.y, 5000);
  if (await page.evaluate(() => window.__ra08.state.playerId !== 'hero')) await page.locator('.member').nth(0).click();
}
const cache = layout.cache;
await go(cache.x, cache.y + 18, 14000);
await settleChoices();
await page.screenshot({path: `/opt/cursor/artifacts/ra12c/cache-ready-${viewport[0]}x${viewport[1]}.png`});

let beforeClaim = await snap();
if (!beforeClaim.interact) {
  await go(cache.x, cache.y + 8, 8000);
  await go(cache.x + 8, cache.y + 10, 6000);
  beforeClaim = await snap();
}
if (!(await page.locator('#interact').isVisible())) {
  writeFileSync('/opt/cursor/artifacts/ra12c/cache-walk-report.json', JSON.stringify({ok: false, reason: 'cache interact missing', beforeClaim, errors}, null, 2));
  console.log(JSON.stringify({ok: false, reason: 'cache interact missing', beforeClaim, errors}, null, 2));
  await browser.close();
  process.exit(1);
}
await page.locator('#interact').click();
await page.waitForTimeout(200);
const reward = page.locator('#decisions button').first();
await reward.click();
await page.waitForTimeout(250);
const afterClaim = await snap();
await page.screenshot({path: `/opt/cursor/artifacts/ra12c/cache-claimed-${viewport[0]}x${viewport[1]}.png`});

// Revisit cache immediately: Interact must stay hidden and rewards must not change.
await go(cache.x, cache.y + 16, 6000);
const revisit = await snap();
const revisitInteract = await page.locator('#interact').isVisible();

// Backtrack through the rooms and cleared fights.
for (const id of [...outbound].reverse()) await walkHall(id, true);
await go(layout.spawn.x, layout.spawn.y, 10000);
const back = await snap();
await page.screenshot({path: `/opt/cursor/artifacts/ra12c/cache-backtrack-${viewport[0]}x${viewport[1]}.png`});

// Return to the cache, cleared fights and the broken crate.
for (const id of outbound) await walkHall(id);
if (crate) await go(crate.x, crate.y, 10000);
const crateRevisit = await snap();
await walkHall(outbound.at(-1));
await go(cache.x, cache.y + 16, 16000);
if ((await snap()).place !== 'Spillway') {
  await walkHall(outbound.at(-1));
  await go(cache.x, cache.y + 10, 8000);
}
const secondVisit = await snap();
const secondInteract = await page.locator('#interact').isVisible();

await page.reload({waitUntil: 'networkidle'});
await page.waitForFunction(() => window.__ra08?.frame?.status, null, {timeout: 30000});
if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
await page.waitForTimeout(300);
const reloaded = await snap();
for (const id of outbound) await walkHall(id);
await go(cache.x, cache.y + 16, 16000);
if ((await snap()).place !== 'Spillway') {
  await walkHall(outbound.at(-1));
  await go(cache.x, cache.y + 10, 8000);
}
const afterReloadVisit = await snap();
const reloadInteract = await page.locator('#interact').isVisible();

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const report = {
  ok: !!afterClaim.cacheTaken
    && !revisitInteract && !secondInteract && !reloadInteract
    && same(afterClaim.packs, revisit.packs) && same(afterClaim.packs, back.packs)
    && same(afterClaim.packs, secondVisit.packs) && same(afterClaim.packs, reloaded.packs)
    && same(afterClaim.packs, afterReloadVisit.packs)
    && same(afterClaim.collected, back.collected) && same(afterClaim.collected, reloaded.collected)
    && same(afterClaim.cleared, back.cleared) && same(afterClaim.cleared, reloaded.cleared)
    && afterClaim.cacheTaken === reloaded.cacheTaken
    && afterClaim.cleared.includes('basin')
    && secondVisit.place === 'Spillway' && afterReloadVisit.place === 'Spillway'
    && (!crate || afterClaim.broken.includes(crate.id))
    && (!crate || afterClaim.collected.includes(crate.id))
    && same(afterClaim.broken, crateRevisit.broken) && same(afterClaim.collected, crateRevisit.collected)
    && same(afterClaim.broken, reloaded.broken) && same(afterClaim.collected, reloaded.collected),
  outbound,
  beforeClaim,
  afterClaim,
  revisit: {...revisit, interact: revisitInteract},
  back,
  crateRevisit,
  secondVisit: {...secondVisit, interact: secondInteract},
  reloaded,
  afterReloadVisit: {...afterReloadVisit, interact: reloadInteract},
  errors,
};
writeFileSync('/opt/cursor/artifacts/ra12c/cache-walk-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (!report.ok) process.exit(1);
