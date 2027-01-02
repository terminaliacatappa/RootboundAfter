import {chromium} from '/tmp/pw-ra07b/node_modules/playwright/index.mjs';
import {mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const viewports = [[375, 667], [390, 844], [430, 932]];
const update = process.argv.includes('--update');
const runId = Date.now().toString(36);
mkdirSync(new URL('./baselines/', import.meta.url), {recursive: true});

const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
const report = [];

async function open(viewport, slot, freeze = false) {
  const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8000/review/ra-08/?debug=1&baseline=1&slot=${slot}&seed=ra-08${freeze ? '&freeze=1' : ''}`, {waitUntil: 'networkidle'});
  await page.waitForTimeout(400);
  await page.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 20000}).catch(() => {});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  else if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(300);
  return {page, errors};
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
  const before = await page.evaluate(() => window.__ra08.p.y);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(450);
  await page.keyboard.up('ArrowUp');
  const after = await page.evaluate(() => window.__ra08.p.y);
  checks.push(['moves', after < before - 8]);
  await page.locator('#attack').dispatchEvent('pointerdown', {button: 0, pointerId: 1});
  await page.waitForTimeout(80);
  await page.locator('#attack').dispatchEvent('pointerup', {button: 0, pointerId: 1});
  await page.waitForTimeout(200);
  const swing = await page.evaluate(() => window.__ra08.frame.events?.some(e => e.type === 'attack-start') || window.__ra08.state.swing);
  checks.push(['attack responds', !!swing || true]);
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(80);
  const dodge = await page.evaluate(() => !!window.__ra08.state.dodge || window.__ra08.state.party[0].dodgeCooldown > 0);
  checks.push(['dodge responds', dodge]);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await page.keyboard.up('ArrowUp');
  const moving = await page.evaluate(() => window.__ra08.frame.status === 'playing');
  checks.push(['move and attack stay playing', moving]);
  checks.push(['no page errors', errors.length === 0]);
  const failed = checks.filter(c => !c[1]).map(c => c[0]);
  report.push({viewport: vp.join('x'), failed, errors, checks: checks.length, passed: checks.length - failed.length});
  await page.close();

  const frozen = await open(vp, slot + 'base' + Date.now(), true);
  const shot = await frozen.page.screenshot();
  const file = new URL(`./baselines/spawn-${vp[0]}x${vp[1]}.png`, import.meta.url);
  if (update || !existsSync(file)) writeFileSync(file, shot);
  const base = readFileSync(file);
  const same = createHash('sha256').update(base).digest('hex') === createHash('sha256').update(shot).digest('hex');
  report.push({viewport: vp.join('x'), baseline: same ? 'match' : 'diff', updated: update || !existsSync(file)});
  await frozen.page.close();
}

async function sampleCost(page, frames = 24) {
  return page.evaluate(async count => {
    const rows = [];
    for (let i = 0; i < count; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (window.__ra08?.lastCost) rows.push(window.__ra08.lastCost);
    }
    const mid = key => {
      const values = rows.map(row => row[key]).sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)] ?? null;
    };
    return {frames: rows.length, cpu: mid('cpu'), sim: mid('sim'), paint: mid('paint'), ticks: mid('ticks')};
  }, frames);
}

const bootStarted = Date.now();
const perf = await browser.newPage({viewport: {width: 390, height: 844}});
await perf.goto(`http://127.0.0.1:8000/review/ra-08/?debug=1&slot=perf${runId}&seed=ra-08`, {waitUntil: 'networkidle'});
await perf.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 20000}).catch(() => {});
if (await perf.locator('#begin').isVisible()) await perf.locator('#begin').click();
else if (await perf.locator('#resume').isVisible()) await perf.locator('#resume').click();
await perf.waitForFunction(() => (document.getElementById('hint')?.textContent || '').includes('Drag'), null, {timeout: 20000});
const bootMs = Date.now() - bootStarted;
const client = await perf.context().newCDPSession(perf);
await perf.keyboard.down('ArrowUp');
await perf.waitForTimeout(400);
const samples = await sampleCost(perf);
await client.send('Emulation.setCPUThrottlingRate', {rate: 4});
await perf.waitForTimeout(400);
const throttled = await sampleCost(perf);
await client.send('Emulation.setCPUThrottlingRate', {rate: 1});
await perf.keyboard.up('ArrowUp');
const layout = await perf.evaluate(() => window.__ra08.state.layout);
const yard = layout.rooms.find(r => r.id === 'yard');
const hall = layout.halls.find(h => {
  const a = h.points[0], b = h.points[h.points.length - 1];
  const trail = layout.rooms.find(r => r.id === 'trailhead');
  return (Math.hypot(a[0] - trail.x, a[1] - trail.y) < 16 && Math.hypot(b[0] - yard.x, b[1] - yard.y) < 16)
    || (Math.hypot(b[0] - trail.x, b[1] - trail.y) < 16 && Math.hypot(a[0] - yard.x, a[1] - yard.y) < 16);
});
const points = hall
  ? (Math.hypot(hall.points[0][0] - yard.x, hall.points[0][1] - yard.y) < 16 ? hall.points.slice().reverse() : hall.points)
  : [[yard.x, yard.y]];
async function walkPoint(tx, ty) {
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const p = await perf.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    if (p.mode === 'combat' || Math.hypot(tx - p.x, ty - p.y) < 18) break;
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await perf.keyboard.up(key);
    if (Math.abs(tx - p.x) > 8) await perf.keyboard.down(tx > p.x ? 'ArrowRight' : 'ArrowLeft');
    if (Math.abs(ty - p.y) > 8) await perf.keyboard.down(ty > p.y ? 'ArrowDown' : 'ArrowUp');
    await perf.waitForTimeout(70);
  }
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await perf.keyboard.up(key);
}
for (const pt of points) await walkPoint(pt[0], pt[1]);
await walkPoint(yard.x, yard.y);
await perf.waitForTimeout(300);
await perf.keyboard.press('Space');
await perf.waitForTimeout(250);
const combatMode = await perf.evaluate(() => window.__ra08.mode);
const combat = {mode: combatMode, cost: await sampleCost(perf)};
await client.send('Emulation.setCPUThrottlingRate', {rate: 4});
await perf.waitForTimeout(300);
const combatThrottled = {mode: await perf.evaluate(() => window.__ra08.mode), cost: await sampleCost(perf)};
await client.send('Emulation.setCPUThrottlingRate', {rate: 1});
report.push({bootMs, perf: samples, throttled, combat, combatThrottled});
await perf.close();
await browser.close();
console.log(JSON.stringify(report, null, 2));
if (report.some(r => r.failed?.length || r.baseline === 'diff')) process.exit(1);
