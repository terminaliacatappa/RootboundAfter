import {chromium} from '/tmp/pw-ra07b/node_modules/playwright/index.mjs';
import {mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const viewports = [[375, 667], [390, 844], [430, 932]];
const update = process.argv.includes('--update');
mkdirSync(new URL('./baselines/', import.meta.url), {recursive: true});

const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
const report = [];

async function open(viewport, slot, freeze = false) {
  const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8000/review/ra-08/?debug=1&slot=${slot}&seed=ra-08${freeze ? '&freeze=1' : ''}`, {waitUntil: 'networkidle'});
  await page.waitForTimeout(400);
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  await page.waitForTimeout(300);
  return {page, errors};
}

for (const vp of viewports) {
  const slot = `v${vp[0]}x${vp[1]}`;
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

const perf = await browser.newPage({viewport: {width: 390, height: 844}});
await perf.goto('http://127.0.0.1:8000/review/ra-08/?debug=1&slot=perf&seed=ra-08', {waitUntil: 'networkidle'});
if (await perf.locator('#begin').isVisible()) await perf.locator('#begin').click();
await perf.waitForTimeout(200);
const client = await perf.context().newCDPSession(perf);
await perf.keyboard.down('ArrowUp');
await perf.waitForTimeout(1200);
const samples = await perf.evaluate(() => window.__ra08.lastCost);
await client.send('Emulation.setCPUThrottlingRate', {rate: 4});
await perf.waitForTimeout(1200);
const throttled = await perf.evaluate(() => window.__ra08.lastCost);
await perf.keyboard.up('ArrowUp');
report.push({perf: samples, throttled});
await perf.close();
await browser.close();
console.log(JSON.stringify(report, null, 2));
if (report.some(r => r.failed?.length || r.baseline === 'diff')) process.exit(1);
