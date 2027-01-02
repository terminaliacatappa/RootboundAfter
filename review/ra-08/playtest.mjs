import {chromium} from '/tmp/pw-ra07b/node_modules/playwright/index.mjs';
import {mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const viewports = [[375, 667], [390, 844], [430, 932]];
const update = process.argv.includes('--update');
const runId = Date.now().toString(36);
const browser = await chromium.launch({headless: true, args: ['--no-sandbox']});
const report = [];
mkdirSync(new URL('./baselines/', import.meta.url), {recursive: true});

async function open(viewport, slot, extra = '') {
  const page = await browser.newPage({viewport: {width: viewport[0], height: viewport[1]}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8000/review/ra-08/?debug=1&baseline=1&slot=${slot}&seed=ra-08${extra}`, {waitUntil: 'networkidle'});
  await page.waitForTimeout(350);
  await page.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 20000}).catch(() => {});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  else if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(280);
  return {page, errors};
}

async function release(page) {
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await page.keyboard.up(key);
}

async function go(page, tx, ty, ms = 7000) {
  const start = Date.now();
  let last = null, stuck = 0;
  while (Date.now() - start < ms) {
    if (await page.locator('#choices').isVisible()) {
      await page.locator('#choices button').first().click();
      await page.waitForTimeout(120);
    }
    const p = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    if (p.mode === 'combat') break;
    if (Math.hypot(tx - p.x, ty - p.y) < 18) break;
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) stuck++;
    else stuck = 0;
    last = p;
    await release(page);
    const dx = tx - p.x, dy = ty - p.y;
    if (stuck > 6) {
      await page.keyboard.down(stuck % 2 ? (dx > 0 ? 'ArrowLeft' : 'ArrowRight') : (dy > 0 ? 'ArrowUp' : 'ArrowDown'));
      await page.waitForTimeout(180);
      await release(page);
    }
    if (Math.abs(dx) > 8) await page.keyboard.down(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
    if (Math.abs(dy) > 8) await page.keyboard.down(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    await page.waitForTimeout(70);
  }
  await release(page);
  return page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
}

function hallBetween(layout, a, b) {
  return layout.halls.find(h => {
    const p0 = h.points[0], p1 = h.points[h.points.length - 1];
    const ab = Math.hypot(p0[0] - a.x, p0[1] - a.y) < 16 && Math.hypot(p1[0] - b.x, p1[1] - b.y) < 16;
    const ba = Math.hypot(p1[0] - a.x, p1[1] - a.y) < 16 && Math.hypot(p0[0] - b.x, p0[1] - b.y) < 16;
    return ab || ba;
  });
}

function roomRoute(layout, fromId, toId) {
  if (fromId === toId) return [toId];
  const adj = Object.fromEntries(layout.rooms.map(r => [r.id, []]));
  for (const hall of layout.halls) {
    const a = layout.rooms.find(r => Math.hypot(r.x - hall.points[0][0], r.y - hall.points[0][1]) < 16);
    const b = layout.rooms.find(r => Math.hypot(r.x - hall.points.at(-1)[0], r.y - hall.points.at(-1)[1]) < 16);
    if (a && b) { adj[a.id].push(b.id); adj[b.id].push(a.id); }
  }
  const prev = {[fromId]: null};
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === toId) break;
    for (const next of adj[cur] || []) if (!(next in prev)) { prev[next] = cur; queue.push(next); }
  }
  if (!(toId in prev)) return [toId];
  const ids = [];
  for (let cur = toId; cur; cur = prev[cur]) ids.push(cur);
  return ids.reverse();
}

async function walkTo(page, tx, ty, ms = 10000) {
  return go(page, tx, ty, ms);
}

async function walkRoom(page, room) {
  const snap = await page.evaluate(() => ({
    layout: window.__ra08.state.layout,
    from: {x: window.__ra08.p.x, y: window.__ra08.p.y},
  }));
  if (Math.hypot(snap.from.x - room.x, snap.from.y - room.y) < 70) return;
  const nearest = snap.layout.rooms
    .map(r => ({r, d: Math.hypot(r.x - snap.from.x, r.y - snap.from.y)}))
    .sort((a, b) => a.d - b.d)[0].r;
  const ids = roomRoute(snap.layout, nearest.id, room.id);
  const byId = Object.fromEntries(snap.layout.rooms.map(r => [r.id, r]));
  for (let i = 1; i < ids.length; i++) {
    const a = byId[ids[i - 1]], b = byId[ids[i]];
    const hall = hallBetween(snap.layout, a, b);
    if (hall) {
      const points = Math.hypot(hall.points[0][0] - b.x, hall.points[0][1] - b.y) < 16 ? hall.points.slice().reverse() : hall.points;
      for (const pt of points) await go(page, pt[0], pt[1], 9000);
    }
    await go(page, b.x, b.y, 8000);
    if ((await page.evaluate(() => window.__ra08.mode)) === 'combat') return;
  }
}

async function pickChoices(page) {
  for (let n = 0; n < 4 && await page.locator('#choices').isVisible(); n++) {
    await page.locator('#choices button').first().click();
    await page.waitForTimeout(180);
  }
}

async function goRoom(page, room, resolveFight = true) {
  if (resolveFight) await pickChoices(page);
  await walkRoom(page, room);
  const foe = await page.evaluate(id => {
    const group = window.__ra08.state.groups.find(g => g.id === id && !g.cleared);
    return group?.enemies.find(e => e.hp !== 0) || null;
  }, room.id);
  if (foe) await go(page, foe.x, foe.y + 28, 8000);
  await engageNearby(page, 2500);
  if (resolveFight && (await page.evaluate(() => window.__ra08.mode)) === 'combat') await fight(page);
  if (resolveFight) await pickChoices(page);
  if (resolveFight) await go(page, room.x, room.y, 6000);
  return page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
}

async function engageNearby(page, ms = 4000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const mode = await page.evaluate(() => window.__ra08.mode);
    if (mode === 'combat') return true;
    await page.waitForTimeout(120);
  }
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  return (await page.evaluate(() => window.__ra08.mode)) === 'combat';
}

async function fight(page, ms = 22000) {
  await engageNearby(page);
  const start = Date.now();
  while (Date.now() - start < ms) {
    const state = await page.evaluate(() => {
      const p = window.__ra08.p;
      const enemies = (window.__ra08.state.arena?.enemies || []).filter(e => e.hp > 0);
      enemies.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      return {
        mode: window.__ra08.mode,
        choice: window.__ra08.state.choice,
        result: window.__ra08.frame.run?.result || null,
        px: p.x, py: p.y,
        foe: enemies[0] ? {x: enemies[0].x, y: enemies[0].y} : null,
      };
    });
    if (state.choice || state.mode !== 'combat' || state.result) {
      await release(page);
      return state;
    }
    await release(page);
    if (state.foe && Math.hypot(state.foe.x - state.px, state.foe.y - state.py) > 26) {
      if (Math.abs(state.foe.x - state.px) > 8) await page.keyboard.down(state.foe.x > state.px ? 'ArrowRight' : 'ArrowLeft');
      if (Math.abs(state.foe.y - state.py) > 8) await page.keyboard.down(state.foe.y > state.py ? 'ArrowDown' : 'ArrowUp');
    }
    await page.keyboard.press('Space');
    await page.waitForTimeout(160);
  }
  await release(page);
  return page.evaluate(() => ({mode: window.__ra08.mode, choice: window.__ra08.state.choice}));
}

function hash(buf) { return createHash('sha256').update(buf).digest('hex'); }

function rawRgb(file) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {maxBuffer: 20_000_000});
  if (result.status !== 0) throw new Error(result.stderr.toString() || 'ffmpeg decode failed');
  return result.stdout;
}

function pixelDelta(a, b) {
  if (a.length !== b.length) return 1;
  let changed = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) changed++;
  }
  return changed / (a.length / 3);
}

async function baseline(page, name) {
  await page.evaluate(() => {
    const line = document.getElementById('loadout');
    if (line) line.hidden = true;
    const banner = document.getElementById('banner');
    if (banner) banner.hidden = true;
    if (window.__ra08) window.__ra08.freeze = true;
  });
  await page.waitForTimeout(120);
  const shot = await page.screenshot();
  const file = new URL(`./baselines/${name}.png`, import.meta.url);
  if (update || !existsSync(file)) writeFileSync(file, shot);
  const basePath = fileURLToPath(file);
  const shotPath = `/tmp/ra08-${name}.png`;
  writeFileSync(shotPath, shot);
  const delta = pixelDelta(rawRgb(basePath), rawRgb(shotPath));
  return {baseline: name, result: delta <= 0.02 ? 'match' : 'diff', delta: Number(delta.toFixed(4)), updated: update || !existsSync(file)};
}

for (const vp of viewports) {
  const tag = `${vp[0]}x${vp[1]}`;
  const {page, errors} = await open(vp, `play${tag}${runId}`);
  const checks = [];
  checks.push(['debug line hidden in baseline view', !(await page.locator('#loadout').isVisible())]);
  const recovery = await page.evaluate(() => window.__ra08.p.recoveryShown);
  checks.push(['recovery finite', Number.isFinite(recovery)]);
  const spawn = await page.evaluate(() => {
    const dodge = document.getElementById('dodge').getBoundingClientRect();
    const canvas = document.getElementById('world');
    const scale = canvas.clientHeight / canvas.height;
    const cam = window.__ra08.cam;
    const p = window.__ra08.p;
    const screenY = (p.y - cam.y) * scale;
    return {screenY, dodgeTop: dodge.top, clear: screenY < dodge.top - 24};
  });
  checks.push(['spawn clear of dodge', spawn.clear]);
  const playerText = await page.locator('body').innerText();
  checks.push(['player UI has no placeholders', !/PLACEHOLDER|NaN|undefined/.test(playerText)]);
  if (vp[0] !== 390) {
    const before = await page.evaluate(() => window.__ra08.p.y);
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(450);
    await page.keyboard.up('ArrowUp');
    const after = await page.evaluate(() => window.__ra08.p.y);
    checks.push(['moves', after < before - 8]);
    checks.push(['no page errors', errors.length === 0]);
    const failed = checks.filter(c => !c[1]).map(c => c[0]);
    report.push({viewport: tag, failed, recovery, spawn, errors, checks: checks.length, passed: checks.length - failed.length});
    await page.close();
    continue;
  }
  const rooms = await page.evaluate(() => window.__ra08.state.layout.rooms.map(r => ({id: r.id, x: r.x, y: r.y})));
  const byId = Object.fromEntries(rooms.map(r => [r.id, r]));
  const route = ['trailhead', 'yard', 'bunker', 'lookout', 'pump', 'shelter', 'secret'];
  const reached = [];
  for (const id of route) {
    const room = byId[id];
    if (id === 'secret') {
      await goRoom(page, byId.bunker, false);
      const growth = await page.evaluate(() => window.__ra08.state.breakables.find(b => b.id === 'growth-secret'));
      if (growth && !growth.broken) {
        await walkRoom(page, byId.bunker);
        await walkTo(page, growth.x - 20, growth.y, 10000);
        for (let i = 0; i < 8; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(160); }
      }
    }
    await goRoom(page, room, false);
    await engageNearby(page, 1800);
    if (id === 'shelter' && (await page.evaluate(() => window.__ra08.mode)) === 'combat') {
      const warned = await page.evaluate(async () => {
        const start = Date.now();
        while (Date.now() - start < 5000) {
          if (window.__ra08.state.arena?.enemies.some(e => e.kind === 'mimosa' && e.telegraph)) return true;
          await new Promise(r => setTimeout(r, 80));
        }
        return false;
      });
      checks.push(['mimosa warning', warned]);
    }
    if ((await page.evaluate(() => window.__ra08.mode)) === 'combat') await fight(page);
    if (await page.locator('#choices').isVisible()) {
      const labels = await page.locator('#choices button span').allTextContents();
      checks.push([`instinct labels ${tag}`, labels.every(t => /Long Reach|Quick Dodge|Wide Skill/.test(t) && !/PLACEHOLDER/.test(t))]);
      await pickChoices(page);
    }
    await go(page, room.x, room.y, 6000);
    let here = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    if (here.mode !== 'combat' && Math.hypot(here.x - room.x, here.y - room.y) >= 90) {
      await goRoom(page, room, false);
      if ((await page.evaluate(() => window.__ra08.mode)) === 'combat') await fight(page);
      if (await page.locator('#choices').isVisible()) await pickChoices(page);
      await go(page, room.x, room.y, 6000);
      here = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, mode: window.__ra08.mode}));
    }
    const ok = here.mode !== 'combat' && Math.hypot(here.x - room.x, here.y - room.y) < 90;
    reached.push({id, ok, ...here});
  }
  checks.push(['walked room exits', reached.every(r => r.ok)]);
  const lookout = byId.lookout;
  await goRoom(page, lookout);
  await walkTo(page, lookout.x, lookout.y - 20, 8000);
  if (await page.locator('#tactics').isEnabled()) await page.locator('#tactics').click();
  await page.waitForTimeout(300);
  const extracted = await page.evaluate(() => window.__ra08.frame.run?.result || null);
  checks.push(['extract at lookout', extracted?.kind === 'extract' && extracted.instinctsExpired === true]);
  checks.push(['no page errors', errors.length === 0]);
  const failed = checks.filter(c => !c[1]).map(c => c[0]);
  report.push({viewport: tag, failed, reached, recovery, spawn, errors, checks: checks.length, passed: checks.length - failed.length});
  await page.close();
}

{
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  await page.goto(`http://127.0.0.1:8000/review/ra-08/?slot=playerui${runId}&seed=ra-08`, {waitUntil: 'networkidle'});
  await page.locator('#begin, #resume').first().waitFor({state: 'visible', timeout: 20000}).catch(() => {});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  else if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(400);
  const text = await page.locator('body').innerText();
  report.push({
    playerUi: {
      debugHidden: !(await page.locator('#loadout').isVisible()),
      clean: !/PLACEHOLDER|NaN|undefined|recovery NaN/.test(text),
      skill: await page.locator('#skillLabel').textContent(),
    },
  });
  await page.close();
}

{
  const {page} = await open([390, 844], 'dodgeui' + runId);
  const before = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y}));
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(50);
  const mid = await page.evaluate(() => ({
    invuln: window.__ra08.p.invulnTicks || 0,
    cooldown: window.__ra08.state.dodgeTimers?.[0]?.remaining || 0,
    stamina: window.__ra08.p.stamina,
    dx: window.__ra08.state.dodge?.dx ?? 0,
    dy: window.__ra08.state.dodge?.dy ?? 0,
  }));
  await page.waitForTimeout(180);
  await page.keyboard.up('ArrowRight');
  const after = await page.evaluate(() => ({
    x: window.__ra08.p.x, y: window.__ra08.p.y,
    invuln: window.__ra08.p.invulnTicks || 0,
    cooldown: window.__ra08.state.dodgeTimers?.[0]?.remaining || window.__ra08.p.dodgeCooldown || 0,
    stamina: window.__ra08.p.stamina,
  }));
  after.invuln = Math.max(after.invuln, mid.invuln);
  after.cooldown = Math.max(after.cooldown, mid.cooldown);
  await page.waitForTimeout(1100);
  const leftBefore = await page.evaluate(() => window.__ra08.p.x);
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(180);
  await page.keyboard.up('ArrowLeft');
  const leftAfter = await page.evaluate(() => ({x: window.__ra08.p.x, dx: window.__ra08.state.dodge?.dx ?? -1}));
  report.push({dodge: {
    dx: after.x - before.x, leftDx: leftAfter.x - leftBefore, stickDx: mid.dx, stickDy: mid.dy,
    invuln: after.invuln, cooldown: after.cooldown, stamina: after.stamina ?? mid.stamina,
  }});
  await page.close();
}

{
  const {page} = await open([390, 844], 'evolve' + runId);
  const rooms = await page.evaluate(() => Object.fromEntries(window.__ra08.state.layout.rooms.map(r => [r.id, r])));
  await goRoom(page, rooms.yard, false);
  await fight(page);
  if (await page.locator('#choices').isVisible()) {
    const labels = await page.locator('#choices button span').allTextContents();
    await page.locator('#choices button').nth(0).click();
    await page.waitForTimeout(160);
    if (await page.locator('#choices').isVisible()) await page.locator('#choices button').nth(0).click();
    report.push({upgradeOffer: labels});
  }
  await goRoom(page, rooms.bunker, false);
  await fight(page);
  const evoVisible = await page.locator('#choices').isVisible();
  const evoText = evoVisible ? await page.locator('#choices').innerText() : '';
  const choiceHudClear = evoVisible ? await page.evaluate(() => document.getElementById('instincts').hidden && document.getElementById('banner').hidden) : true;
  if (evoVisible) {
    await page.locator('#choices button').nth(1).click();
    await page.waitForTimeout(160);
    if (await page.locator('#choices').isVisible()) await page.locator('#choices button').nth(0).click();
  }
  const evolved = await page.evaluate(() => window.__ra08.state.instincts.hero);
  report.push({evolution: {evoVisible, evoText, evolved, upgraded: (evolved?.owned?.PLACEHOLDER_INSTINCT_REACH || 0) >= 1, choiceHudClear}});
  await page.close();
}

{
  const {page} = await open([390, 844], 'rescueextract' + runId);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(700); await page.keyboard.up('ArrowRight');
  if (await page.locator('#interact').isVisible()) await page.locator('#interact').click();
  await page.waitForTimeout(200);
  const carried = await page.evaluate(() => window.__ra08.state.rescue.carriedBy);
  const carryHud = await page.evaluate(() => document.getElementById('instincts').textContent);
  const trail = await page.evaluate(() => window.__ra08.state.layout.rooms.find(r => r.id === 'trailhead'));
  await walkTo(page, trail.x, trail.y + 48, 6000);
  if (await page.locator('#tactics').isEnabled()) await page.locator('#tactics').click();
  await page.waitForTimeout(300);
  const result = await page.evaluate(() => window.__ra08.frame.run?.result || null);
  const carryingHud = await page.evaluate(() => ({
    hidden: document.getElementById('instincts').hidden,
    text: document.getElementById('instincts').textContent,
  }));
  report.push({rescueExtract: {
    carried, result, again: await page.locator('#again').isVisible(),
    carryingHudShown: /Carrying/.test(carryHud),
    carryingHudCleared: carryingHud.hidden || !/Carrying/.test(carryingHud.text),
  }});
  await page.close();
}

{
  const {page} = await open([390, 844], 'reload' + runId);
  await go(page, 660, 1320, 3000);
  const before = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, seed: window.__ra08.seed}));
  await page.reload({waitUntil: 'networkidle'});
  await page.waitForTimeout(400);
  if (await page.locator('#resume').isVisible()) await page.locator('#resume').click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({x: window.__ra08.p.x, y: window.__ra08.p.y, seed: window.__ra08.seed, status: window.__ra08.frame.status}));
  report.push({reload: {before, after, sameSeed: before.seed === after.seed, movedBack: Math.hypot(after.x - before.x, after.y - before.y) < 8}});
  await page.close();
}

{
  const {page} = await open([390, 844], 'defeat' + runId);
  const yard = await page.evaluate(() => window.__ra08.state.layout.rooms.find(r => r.id === 'yard'));
  await goRoom(page, yard, false);
  await engageNearby(page, 5000);
  const inCombat = await page.evaluate(() => window.__ra08.mode);
  await page.evaluate(() => window.__ra08.forceDefeat());
  await page.waitForTimeout(300);
  const result = await page.evaluate(() => window.__ra08.frame.run?.result || {kind: window.__ra08.mode});
  const again = await page.locator('#again').isVisible();
  report.push({defeat: result, inCombat, again});
  await page.close();
}

{
  const page = await browser.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  await page.goto(`http://127.0.0.1:8000/review/ra-08/?debug=1&slot=reduce${runId}&seed=ra-08`, {waitUntil: 'networkidle'});
  if (await page.locator('#begin').isVisible()) await page.locator('#begin').click();
  await page.waitForTimeout(300);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowUp');
  const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  report.push({reducedMotion: reduced, playing: await page.evaluate(() => window.__ra08.frame.status)});
  await page.close();
}

{
  const {page} = await open([390, 844], 'shots' + Date.now());
  const yard = await page.evaluate(() => window.__ra08.state.layout.rooms.find(r => r.id === 'yard'));
  await goRoom(page, yard, false);
  await engageNearby(page, 8000);
  await page.waitForTimeout(400);
  const combatMode = await page.evaluate(() => window.__ra08.mode);
  report.push({combatMode});
  if (combatMode !== 'combat') throw new Error('combat baseline captured outside combat');
  await page.evaluate(() => { window.__ra08.freeze = true; window.__ra08.stageShot('combat'); });
  report.push(await baseline(page, 'combat-390x844'));
  await page.evaluate(() => { if (window.__ra08) window.__ra08.freeze = false; });
  await fight(page);
  await page.waitForTimeout(250);
  const choiceUp = await page.locator('#choices').isVisible();
  report.push({choiceUp, labels: choiceUp ? await page.locator('#choices button span').allTextContents() : []});
  if (!choiceUp) throw new Error('instinct baseline captured without a choice');
  await page.evaluate(() => { window.__ra08.freeze = true; window.__ra08.stageShot('room'); });
  report.push(await baseline(page, 'instinct-390x844'));
  await page.close();
}

{
  const {page} = await open([390, 844], 'carry390' + Date.now());
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(640); await page.keyboard.up('ArrowRight');
  if (await page.locator('#interact').isVisible()) await page.locator('#interact').click();
  await page.waitForTimeout(1700);
  report.push({carried: await page.evaluate(() => window.__ra08.state.rescue.carriedBy)});
  await page.evaluate(() => { window.__ra08.freeze = true; window.__ra08.stageShot('carry'); });
  report.push(await baseline(page, 'carrier-390x844'));
  await page.close();
}

for (const vp of viewports) {
  if (vp[0] === 390) continue;
  const {page} = await open(vp, `base${vp[0]}` + Date.now());
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(640); await page.keyboard.up('ArrowRight');
  if (await page.locator('#interact').isVisible()) await page.locator('#interact').click();
  await page.waitForTimeout(1700);
  report.push({carried: await page.evaluate(() => window.__ra08.state.rescue.carriedBy)});
  await page.evaluate(() => { window.__ra08.freeze = true; window.__ra08.stageShot('carry'); });
  report.push(await baseline(page, `carrier-${vp[0]}x${vp[1]}`));
  await page.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
const bad = report.some(r => r.failed?.length || r.baseline && r.result === 'diff' || r.reload && !r.reload.movedBack || r.defeat && (r.defeat.kind !== 'defeat' || !r.again) || r.reducedMotion === false || r.rescueExtract && (r.rescueExtract.carried !== 'hero' || r.rescueExtract.result?.kind !== 'extract' || !r.rescueExtract.result?.rescued || r.rescueExtract.carryingHudCleared === false || r.rescueExtract.carryingHudShown === false) || r.evolution && (!r.evolution.evolved?.evolved || r.evolution.choiceHudClear === false) || r.playerUi && (!r.playerUi.debugHidden || !r.playerUi.clean) || r.dodge && (r.dodge.dx < 18 || r.dodge.leftDx > -18 || r.dodge.stickDx < 0.9 || Math.abs(r.dodge.stickDy) > 0.1 || r.dodge.invuln < 1 || r.dodge.cooldown < 20 || r.dodge.stamina != null));
if (bad) process.exit(1);
