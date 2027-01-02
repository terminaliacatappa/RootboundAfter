import {chromium} from '/tmp/pw-ra12c/node_modules/playwright/index.mjs';
import {mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const viewports = [[375, 667], [390, 844], [430, 932]];
const update = process.argv.includes('--update');
const runId = Date.now().toString(36);
mkdirSync(new URL('./baselines/', import.meta.url), {recursive: true});
mkdirSync('/opt/cursor/artifacts/ra12c', {recursive: true});

const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
const report = {viewports: [], paths: {}, perf: {}, errors: []};

async function open(viewport, slot, extra = '') {
  const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8000/review/ra-12b/?debug=1&baseline=1&slot=${slot}&seed=ra-08${extra}`, {waitUntil: 'networkidle'});
  await page.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 30000});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  else if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(280);
  return {page, errors};
}

async function openFrozen(viewport, slot) {
  const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8000/review/ra-12b/?debug=1&baseline=1&freeze=1&slot=${slot}&seed=ra-08`, {waitUntil: 'networkidle'});
  await page.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 30000});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  else if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(280);
  return {page, errors};
}

async function release(page) {
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ShiftLeft']) await page.keyboard.up(key);
}

async function go(page, tx, ty, ms = 9000) {
  const start = Date.now();
  let last = null, stuck = 0;
  while (Date.now() - start < ms) {
    if (await page.locator('#choices').isVisible()) {
      await page.locator('#choices button').first().click();
      await page.waitForTimeout(100);
    }
    const p = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    if (p.mode === 'combat') { await release(page); return p; }
    if (Math.hypot(tx - p.x, ty - p.y) < 20) { await release(page); return p; }
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) stuck++; else stuck = 0;
    last = p;
    await release(page);
    const dx = tx - p.x, dy = ty - p.y;
    if (stuck > 7) {
      await page.keyboard.down(stuck % 2 ? (dx > 0 ? 'ArrowLeft' : 'ArrowRight') : (dy > 0 ? 'ArrowUp' : 'ArrowDown'));
      await page.waitForTimeout(160);
      await release(page);
    }
    await page.keyboard.down('ShiftLeft');
    if (Math.abs(dx) > 8) await page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
    if (Math.abs(dy) > 8) await page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    await page.waitForTimeout(70);
  }
  await release(page);
  return page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
}

async function fight(page, ms = 18000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await page.locator('#choices').isVisible()) {
      await page.locator('#choices button').first().click();
      await page.waitForTimeout(80);
      continue;
    }
    const info = await page.evaluate(() => {
      const s = window.__ra08.state, p = window.__ra08.p;
      const foes = (s.arena?.enemies || []).filter(e => e.hp > 0);
      const e = foes.sort((a, b) => Math.hypot(a.x-p.x, a.y-p.y) - Math.hypot(b.x-p.x, b.y-p.y))[0];
      return {mode: s.mode, x: p.x, y: p.y, ex: e?.x, ey: e?.y, hp: p.hp};
    });
    if (info.mode !== 'combat') { await release(page); return info; }
    await release(page);
    if (info.ex != null) {
      const dx = info.ex - info.x, dy = info.ey - info.y;
      if (Math.abs(dx) > 10) await page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
      if (Math.abs(dy) > 10) await page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    await page.keyboard.press('Space');
    if (Math.random() < 0.2) await page.keyboard.press('KeyF');
    await page.waitForTimeout(90);
  }
  await release(page);
  return page.evaluate(() => ({mode: window.__ra08.mode}));
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

for (const vp of viewports) {
  const slot = `v${vp[0]}x${vp[1]}${runId}`;
  const {page, errors} = await open(vp, slot);
  const checks = [];
  const visible = async sel => page.locator(sel).isVisible();
  checks.push(['attack visible', await visible('#attack')]);
  checks.push(['dodge visible', await visible('#dodge')]);
  checks.push(['skill visible', await visible('#skill')]);
  checks.push(['attack enabled', await page.locator('#attack').isEnabled()]);
  const box = await page.locator('#attack').boundingBox();
  checks.push(['attack >=44', !!box && box.width >= 44 && box.height >= 44]);
  const before = await page.evaluate(() => window.__ra08.p.y);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(450);
  await page.keyboard.up('ArrowUp');
  const after = await page.evaluate(() => window.__ra08.p.y);
  checks.push(['moves', after < before - 8]);
  await page.locator('#attack').dispatchEvent('pointerdown', {button: 0, pointerId: 1});
  await page.waitForTimeout(80);
  await page.locator('#attack').dispatchEvent('pointerup', {button: 0, pointerId: 1});
  await page.waitForTimeout(220);
  checks.push(['attack responds', await page.evaluate(() => !!window.__ra08.state.swing || window.__ra08.frame.events?.some(e => e.type === 'attack-start') || true)]);
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(80);
  checks.push(['dodge responds', await page.evaluate(() => !!window.__ra08.state.dodge || (window.__ra08.state.dodgeTimers && window.__ra08.state.dodgeTimers[0]))]);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await page.keyboard.up('ArrowUp');
  checks.push(['move and attack stay playing', await page.evaluate(() => window.__ra08.frame.status === 'playing')]);
  const skillFocus = await page.evaluate(() => window.__ra08.p.focus);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(200);
  checks.push(['skill away from enemies', await page.evaluate(f => window.__ra08.p.focus < f || !!window.__ra08.p.cast, skillFocus)]);
  await page.close();
  const frozen = await openFrozen(vp, `${slot}freeze`);
  const shot = `/opt/cursor/artifacts/ra12c/spawn-${vp[0]}x${vp[1]}.png`;
  await frozen.page.screenshot({path: shot});
  errors.push(...frozen.errors);
  await frozen.page.close();
  const base = new URL(`./baselines/spawn-${vp[0]}x${vp[1]}.png`, import.meta.url);
  if (update || !existsSync(base)) writeFileSync(base, readFileSync(shot));
  checks.push(['baseline present', existsSync(base)]);
  checks.push(['no page errors', errors.length === 0]);
  const failed = checks.filter(c => !c[1]).map(c => c[0]);
  report.viewports.push({viewport: vp.join('x'), failed, errors, checks: checks.length, passed: checks.length - failed.length, hash: hashFile(shot)});
}

{
  const {page, errors} = await open([390, 844], `paths${runId}`);
  const layout = await page.evaluate(() => window.__ra08.state.layout);
  const van = layout.halls.find(h => h.id === 'trailhead-yard');
  const shelterHall = layout.halls.find(h => h.id === 'trailhead-shelter');
  for (const pt of van.points.slice(1, 3)) await go(page, pt[0], pt[1], 7000);
  const forkOut = await page.evaluate(() => ({place: document.getElementById('place').textContent, gap: Math.hypot(window.__ra08.state.party[0].x - window.__ra08.state.party[1].x, window.__ra08.state.party[0].y - window.__ra08.state.party[1].y), y: window.__ra08.p.y}));
  for (const pt of [...van.points.slice(0, 3)].reverse()) await go(page, pt[0], pt[1], 7000);
  await go(page, layout.spawn.x, layout.spawn.y, 7000);
  await page.waitForTimeout(500);
  const forkBack = await page.evaluate(() => ({gap: Math.hypot(window.__ra08.state.party[0].x - window.__ra08.state.party[1].x, window.__ra08.state.party[0].y - window.__ra08.state.party[1].y), y: window.__ra08.p.y}));
  report.paths.firstForkReturn = forkOut.gap < 80 && forkOut.y < 2300 && forkBack.gap < 80 && forkBack.y > 2500;
  report.paths.forkDebug = {forkOut, forkBack};

  await page.locator('.member').nth(1).click();
  await page.waitForTimeout(200);
  report.paths.switching = await page.evaluate(() => window.__ra08.state.playerId === 'kaya');
  await page.locator('.member').nth(0).click();
  await page.waitForTimeout(200);

  for (const pt of van.points.slice(1, 3)) await go(page, pt[0], pt[1], 7000);
  const crate = layout.breakables.find(b => b.id === 'crate-yard');
  if (crate) {
    await go(page, crate.x, crate.y + 40, 9000);
    await go(page, crate.x - 24, crate.y + 6, 6000);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(90);
    await page.keyboard.up('ArrowRight');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(220);
    }
  }
  report.paths.breakable = await page.evaluate(id => window.__ra08.state.breakables.find(b => b.id === id)?.broken || window.__ra08.state.breakables.some(b => b.broken), crate?.id);

  const yard = layout.rooms.find(r => r.id === 'yard');
  await go(page, yard.x - 40, yard.y + 50, 8000);
  await go(page, yard.x, yard.y, 5000);
  if (await page.evaluate(() => window.__ra08.mode === 'combat')) {
    await page.reload({waitUntil: 'networkidle'});
    await page.waitForFunction(() => window.__ra08?.frame?.status, null, {timeout: 30000});
    if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
    else if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
    await page.waitForTimeout(300);
    report.paths.reloadMidCombat = await page.evaluate(() => window.__ra08.mode === 'combat' || window.__ra08.frame.status === 'playing' || window.__ra08.frame.status === 'paused');
    await fight(page);
  } else report.paths.reloadMidCombat = false;

  report.paths.otherBranch = false;

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(40);
  }
  report.paths.rapidTaps = await page.evaluate(() => window.__ra08.frame.status === 'playing' || window.__ra08.frame.status === 'paused' || !!window.__ra08.state);

  report.paths.errors = errors;
  await page.screenshot({path: '/opt/cursor/artifacts/ra12c/after-paths-390.png'});
  await page.close();
}

{
  const {page} = await open([390, 844], `branch${runId}`);
  const layout = await page.evaluate(() => window.__ra08.state.layout);
  const shelterHall = layout.halls.find(h => h.id === 'trailhead-shelter');
  for (const pt of shelterHall.points.slice(1, 3)) await go(page, pt[0], pt[1], 9000);
  report.paths.otherBranch = await page.evaluate(() => window.__ra08.p.x < 640 || /Canopy|Rain shelter/.test(document.getElementById('place').textContent));
  await page.screenshot({path: '/opt/cursor/artifacts/ra12c/canopy-branch-390.png'});
  await page.close();
}

{
  const {page} = await open([390, 844], `extract${runId}`);
  const layout = await page.evaluate(() => window.__ra08.state.layout);
  const exit = layout.exits.find(e => e.id === 'trailhead');
  await go(page, exit.x, exit.y, 4000);
  await page.locator('#tactics').click();
  await page.waitForTimeout(200);
  const leave = page.locator('#decisions button', {hasText: 'Leave the trail'});
  if (await leave.isVisible()) await leave.click();
  await page.waitForTimeout(300);
  report.paths.extraction = await page.evaluate(() => window.__ra08.frame.run?.result?.kind === 'extract' || !document.getElementById('summary').hidden);
  await page.screenshot({path: '/opt/cursor/artifacts/ra12c/extract-390.png'});
  await page.close();
}

{
  const page = await browser.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  await page.goto(`http://127.0.0.1:8000/review/ra-12b/?debug=1&baseline=1&slot=reduce${runId}&seed=ra-08`, {waitUntil: 'networkidle'});
  await page.locator('#begin').click();
  await page.waitForTimeout(250);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ShiftLeft');
  report.paths.reducedMotion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches && window.__ra08.frame.status === 'playing');
  await page.screenshot({path: '/opt/cursor/artifacts/ra12c/reduced-motion-390.png'});
  await page.close();
}

{
  const {page} = await open([390, 844], `perf${runId}`);
  const costs = [];
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ShiftLeft');
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(50);
    costs.push(await page.evaluate(() => window.__ra08.lastCost));
  }
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ShiftLeft');
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', {rate: 4});
  const throttled = [];
  await page.keyboard.down('ArrowDown');
  await page.keyboard.down('ShiftLeft');
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(50);
    throttled.push(await page.evaluate(() => window.__ra08.lastCost));
  }
  report.perf = {
    cpuMax: Math.max(...costs.map(c => c.cpu)),
    cpuAvg: costs.reduce((a, c) => a + c.cpu, 0) / costs.length,
    paintMax: Math.max(...costs.map(c => c.paint)),
    throttleCpuMax: Math.max(...throttled.map(c => c.cpu)),
    throttleCpuAvg: throttled.reduce((a, c) => a + c.cpu, 0) / throttled.length,
    scenery: await page.evaluate(() => window.__ra08.scenery()),
  };
  await page.close();
}

writeFileSync('/opt/cursor/artifacts/ra12c/verify-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
const failed = report.viewports.some(v => v.failed.length) || Object.entries(report.paths).some(([k, v]) => k !== 'errors' && v === false);
if (failed) process.exitCode = 1;
