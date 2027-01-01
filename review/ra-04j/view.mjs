// Expedition battle view. Reuses battle markup, CSS classes and drawing helpers.
// Never mutates checkpoint HP, Focus or turn order.

import { FOCUS_PIPS, focusPips } from './model.mjs';

const ACTION_PATHS = [
  'M13 1H15V5H13V7H11V9H9V11H7V9H5V7H7V5H9V3H13ZM2 6H4V8H6V10H8V12H10V14H7V12H5V14H3V16H0V13H2V11H4V9H2Z',
  'M7 0H9V4H11V6H15V8H11V10H9V15H7V10H5V8H1V6H5V4H7ZM12 1H14V3H12ZM2 11H4V13H2Z',
  'M6 1H10V2H13V3H15V9H13V11H11V13H9V15H7V13H5V11H3V9H1V3H3V2H6ZM7 4V7H4V9H7V12H9V9H12V7H9V4Z',
];

function actionIcon(index) {
  return `<svg viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path fill-rule="evenodd" fill="currentColor" d="${ACTION_PATHS[index]}"/></svg>`;
}

function clamp(n, a, b) {
  return Math.max(a, Math.min(n, b));
}

function short(value) {
  return String(value).slice(0, 14);
}

function paint(ctx, unit, x, y, size, pose, t) {
  if (unit.foe) {
    if (typeof globalThis.drawUnrooted === 'function') globalThis.drawUnrooted(ctx, unit.kind, x, y, size, t, -1);
    return;
  }
  if (typeof globalThis.drawHero === 'function') globalThis.drawHero(ctx, unit, x, y, size, pose, t, 1);
}

function unitTitle(unit) {
  return `${unit.name}  ${unit.hp}/${unit.maxHp} HP`;
}

export function createBattleView({
  root,
  document: doc = globalThis.document,
  window: win = globalThis.window,
  background = null,
  reducedMotion = false,
} = {}) {
  if (!root) throw new TypeError('battle root is required');
  const documentRef = doc ?? root.ownerDocument;
  let closed = false;
  let frame = 0;
  let last = -Infinity;
  let flash = null;
  let visualHp = new Map();
  let model = null;
  let handlers = {};
  const labels = new Map();
  const marks = new Map();
  let lastW = 0;
  let lastH = 0;

  root.classList.add('ra-battle');
  root.hidden = true;
  root.innerHTML = `
 <div class="bt-field">
   <canvas class="bt-bg" width="256" height="256"></canvas>
   <div class="bt-strip">
     <div class="bt-caption">Turn order</div>
     <div class="bt-order" aria-label="Upcoming turns"></div>
   </div>
   <div class="bt-stage"><canvas class="bt-sprites" aria-hidden="true"></canvas></div>
 </div>
 <div class="bt-command">
   <div class="bt-status"><div class="bt-gold bt-step"></div><div class="bt-msg" aria-live="polite"></div></div>
   <div class="bt-actor">
     <canvas width="56" height="50" class="bt-icon"></canvas>
     <div class="bt-name"></div>
     <div class="bt-power"><span>Focus</span><div></div></div>
   </div>
   <div class="bt-menu"></div>
   <div class="bt-recovery" hidden></div>
 </div>`;

  const $ = (name) => root.querySelector(`.bt-${name}`);
  const stage = $('stage');
  const canvas = $('sprites');
  const ctx = canvas?.getContext?.('2d');

  if (background && $('bg')?.getContext) {
    const img = documentRef.createElement('img');
    img.onload = () => {
      if (!closed) $('bg').getContext('2d').drawImage(img, 0, 0, 256, 256);
    };
    img.src = background;
  }

  function say(heading, text) {
    if ($('step')) $('step').textContent = heading;
    if ($('msg')) $('msg').textContent = text;
  }

  function stamp(el, tokens, extra = {}) {
    if (!el || !tokens) return;
    el.dataset.generation = String(tokens.generation);
    el.dataset.rev = String(tokens.rev);
    el.dataset.checkpointId = String(tokens.checkpointId ?? '');
    el.dataset.seq = String(tokens.seq ?? '');
    el.dataset.actorSlot = String(tokens.actorSlot ?? '');
    if (extra.action) el.dataset.action = extra.action;
    if (extra.targetSlot != null) el.dataset.targetSlot = String(extra.targetSlot);
  }

  function readTokens(el) {
    if (!el?.dataset) return null;
    const generation = Number(el.dataset.generation);
    const rev = Number(el.dataset.rev);
    const seq = el.dataset.seq === '' ? undefined : Number(el.dataset.seq);
    const actorSlot = el.dataset.actorSlot === '' ? undefined : Number(el.dataset.actorSlot);
    if (!Number.isFinite(generation) || !Number.isFinite(rev)) return null;
    return {
      generation,
      rev,
      checkpointId: el.dataset.checkpointId || undefined,
      seq,
      actorSlot,
      action: el.dataset.action,
      targetSlot: el.dataset.targetSlot === undefined || el.dataset.targetSlot === ''
        ? undefined
        : Number(el.dataset.targetSlot),
    };
  }

  function ensureUnits(next) {
    for (const [slot, el] of marks) {
      if (!next.units.some(unit => unit.slot === slot)) {
        el.remove();
        marks.delete(slot);
        labels.delete(slot);
        lastW = 0;
      }
    }
    for (const unit of next.units) {
      if (marks.has(unit.slot)) continue;
      lastW = 0;
      const el = documentRef.createElement(unit.foe ? 'button' : 'div');
      el.className = `bt-unit${unit.foe ? ' bt-foe' : ''}`;
      el.dataset.slot = String(unit.slot);
      el.innerHTML = unit.foe
        ? '<i></i><span></span><div><b></b></div>'
        : '<i></i><span></span><div><b></b></div><div class="bt-pips" aria-hidden="true"></div>';
      if (unit.foe) {
        el.type = 'button';
        el.addEventListener('click', () => {
          const tokens = readTokens(el);
          handlers.onTarget?.(Number(el.dataset.slot), tokens);
        });
      }
      stage.appendChild(el);
      marks.set(unit.slot, el);
    }
  }

  function portrait(canvasEl, unit) {
    const g = canvasEl.getContext?.('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvasEl.width, canvasEl.height);
    paint(g, unit, canvasEl.width * 0.5, canvasEl.height * 0.88, canvasEl.height * 0.78, 'Sit', 0);
  }

  function renderOrder(next) {
    const el = $('order');
    if (!el) return;
    el.replaceChildren();
    for (const unit of next.order) {
      const c = documentRef.createElement('canvas');
      c.width = 52;
      c.height = 44;
      c.setAttribute('aria-label', unit.name);
      c.title = `${unitTitle(unit)} / ${unit.speed} SPD`;
      c.className = unit.foe ? 'bt-bad' : 'bt-good';
      portrait(c, unit);
      el.appendChild(c);
    }
  }

  function renderFocus(next) {
    const box = $('power')?.querySelector('div');
    if (!box) return;
    const value = next.actingFocus;
    if (next.actor?.side !== 'party' || value == null) {
      box.innerHTML = '';
      box.setAttribute('aria-label', 'Enemy turn, no Focus');
      return;
    }
    box.innerHTML = focusPips(value).map((lit) => `<b class="${lit ? 'bt-lit' : ''}"></b>`).join('');
    box.setAttribute('aria-label', `${value} of ${FOCUS_PIPS} focus`);
  }

  function renderIndicators(next, locked) {
    for (const unit of next.units) {
      const el = marks.get(unit.slot);
      if (!el) continue;
      const hp = visualHp.has(unit.slot) ? visualHp.get(unit.slot) : unit.hp;
      el.hidden = hp <= 0 && unit.hp <= 0;
      el.classList.toggle('bt-now', unit.slot === next.actorSlot);
      el.classList.toggle('bt-selected', unit.foe && unit.slot === next.targetSlot && !locked);
      el.classList.toggle('bt-guard', !!unit.guard);
      el.setAttribute('aria-label', unit.side === 'party'
        ? `${unitTitle(unit)} / Focus ${unit.focus} of ${FOCUS_PIPS}`
        : unitTitle(unit));
      if (unit.foe) {
        el.disabled = locked || unit.hp <= 0;
        stamp(el, next, { targetSlot: unit.slot });
      }
      const bar = el.querySelector('b');
      if (bar) bar.style.width = `${(hp / unit.maxHp) * 100}%`;
      const label = el.querySelector('span');
      if (label) {
        const intentMark = unit.foe && unit.kind === 'banyan' && unit.turnsTaken % 3 === 2 ? '! ' : '';
        label.textContent = `${unit.guard ? 'Guard ' : intentMark}${Math.round(hp)}`;
      }
      const pips = el.querySelector('.bt-pips');
      if (pips && unit.side === 'party') {
        pips.innerHTML = focusPips(unit.focus).map((lit) => `<b class="${lit ? 'bt-lit' : ''}"></b>`).join('');
        pips.setAttribute('aria-label', `${unit.name} Focus ${unit.focus} of ${FOCUS_PIPS}`);
      }
    }
  }

  function renderButtons(next, locked) {
    const menu = $('menu');
    if (!menu) return;
    menu.replaceChildren();
    if (next.phase === 'result') {
      const won = next.result?.outcome === 'victory';
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'bt-finish';
      button.textContent = `${won ? 'Continue' : 'Return to camp'} ▸`;
      stamp(button, next);
      button.addEventListener('click', () => handlers.onContinue?.(readTokens(button)));
      menu.appendChild(button);
      return;
    }
    const actor = next.actor?.side === 'party' ? next.actor : next.party.find((unit) => unit.hp > 0);
    if (!actor) return;
    const special = next.actor?.side === 'party' ? next.special : { name: 'Flurry', hint: 'Hit all foes' };
    const strikeNote = next.target
      ? `${Math.max(1, Math.round(actor.atk) - next.target.def)} dmg  +1`
      : 'Choose a target';
    const opts = [
      ['Strike', strikeNote, 'Strike'],
      [special.name, special.hint, special.name],
      ['Guard', 'Heal 5  +1', 'Guard'],
    ];
    opts.forEach(([name, note, action], index) => {
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'bt-action';
      button.innerHTML = `${actionIcon(index)}<strong>${name}</strong><small>${note}</small>`;
      const unaffordable = index === 1 && next.actor?.side === 'party' && !next.skillAffordable;
      button.disabled = locked || next.actor?.side !== 'party' || unaffordable;
      if (index === 1) button.title = 'Costs 2 focus';
      stamp(button, next, { action, targetSlot: next.targetSlot });
      button.addEventListener('click', () => handlers.onAction?.(readTokens(button)));
      menu.appendChild(button);
    });
  }

  function renderRecovery(recovery) {
    const box = $('recovery');
    if (!box) return;
    box.replaceChildren();
    if (!recovery) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const note = documentRef.createElement('div');
    note.className = 'bt-msg';
    note.textContent = recovery.message;
    box.appendChild(note);
    if (recovery.retry) {
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'bt-finish';
      button.textContent = 'Retry save';
      stamp(button, recovery.tokens ?? model);
      button.addEventListener('click', () => handlers.onRetry?.(readTokens(button)));
      box.appendChild(button);
    }
    if (recovery.reload) {
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'bt-finish';
      button.textContent = 'Reload';
      stamp(button, recovery.tokens ?? model);
      button.addEventListener('click', () => handlers.onReload?.(readTokens(button)));
      box.appendChild(button);
    }
  }

  function layout(w, h) {
    if (!canvas || !ctx) return;
    canvas.width = lastW = w;
    canvas.height = lastH = h;
    ctx.imageSmoothingEnabled = false;
    const wide = w / h > 1.5;
    const height = Math.floor(Math.min(w * 0.18, h * (wide ? 0.24 : 0.174), 108));
    const group = (list, foe) => list.forEach((unit, i) => {
      const n = list.length;
      const p = i - (n - 1) / 2;
      const size = height * (unit.kind === 'banyan' ? 1.55 : 1);
      const col = n === 1 ? 0.29 : (i % 2 === 0 ? 0.32 : 0.145);
      const x = w * (foe ? 1 - col : col);
      const y = h * (0.59 + p * (wide ? 0.143 : 0.168) + (n === 1 ? 0.09 : 0));
      labels.set(unit.slot, { x, y, size });
      const el = marks.get(unit.slot);
      if (!el) return;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.width = `${Math.round(clamp(size, 44, w * 0.24))}px`;
      el.style.height = `${Math.round(Math.max(38, size))}px`;
    });
    group(model.party, false);
    group(model.enemies, true);
  }

  function renderFrame(now) {
    if (closed || !model || !ctx || !stage) return;
    frame = win.requestAnimationFrame(renderFrame);
    if (now - last < (flash ? 29 : 85)) return;
    last = now;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    if (w !== lastW || h !== lastH) layout(w, h);
    ctx.clearRect(0, 0, w, h);
    const t = now * 0.001;
    const age = flash ? (now - flash.start) * 0.001 : 0;
    const phase = Math.min(1, age / 0.47);
    const lunging = flash && !flash.heal;
    if (flash && !flash.updated && age >= 0.21) {
      flash.updated = true;
      visualHp = new Map(model.units.map(unit => [unit.slot, unit.hp]));
      renderIndicators(model, true);
    }
    const source = flash?.actorSlot;
    const ordered = [...model.units].sort((a, b) => (labels.get(a.slot)?.y ?? 0) - (labels.get(b.slot)?.y ?? 0));
    for (const unit of ordered) {
      const pos = labels.get(unit.slot);
      if (!pos) continue;
      const hp = visualHp.has(unit.slot) ? visualHp.get(unit.slot) : unit.hp;
      const struck = flash?.destinations?.includes(unit.slot);
      if (hp <= 0 && (!struck || age > 0.5)) continue;
      ctx.save();
      let { x, y, size } = pos;
      const acting = source === unit.slot;
      const dir = unit.foe ? -1 : 1;
      if (!reducedMotion && acting && lunging && flash.destinations[0] != null) {
        const end = labels.get(flash.destinations[0]);
        if (end) {
          const dash = Math.sin(Math.PI * phase);
          x += dash * (end.x - x - dir * size * 0.86) * 0.87;
          y += dash * (end.y - y) - dash * size * 0.12;
        }
      }
      if (!reducedMotion && struck && age > 0.21 && age < 0.47 && !flash.heal) x += Math.sin(age * 94) * 4;
      if (hp <= 0) ctx.globalAlpha = clamp(1 - (age - 0.21) * 3.5, 0, 1);
      if (unit.slot === model.actorSlot && model.phase !== 'result') {
        ctx.beginPath();
        ctx.ellipse(x, y, size * 0.6, size * 0.155, 0, 0, Math.PI * 2);
        ctx.fillStyle = unit.foe ? '#eb493f8c' : '#ffdb7882';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = unit.foe ? '#ffb39a' : '#ffeda1';
        ctx.stroke();
      }
      const pose = acting && lunging && !reducedMotion ? 'Swat' : 'Sit';
      paint(ctx, unit, x, y, size, pose, pose === 'Swat' ? Math.min(0.69, age) : t + unit.slot * 0.44);
      if (!reducedMotion && struck && age > 0.2 && age < 0.51) {
        for (let i = 0; i < 13; i++) {
          const f = (age - 0.2) / 0.31;
          const a = i * 2.4;
          const d = size * (0.18 + 0.53 * f);
          ctx.fillStyle = i % 2 ? '#fff4b7' : flash.heal ? '#73ebac' : '#f18141';
          ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y - size * 0.48 + Math.sin(a) * d), 5 - Math.floor(f * 4), 5 - Math.floor(f * 4));
        }
      }
      ctx.restore();
    }
    if (flash?.result) {
      ctx.font = '24px "Grove Pixel",monospace';
      ctx.textAlign = 'center';
      for (const row of flash.result) {
        const pos = labels.get(row.slot);
        if (!pos) continue;
        const py = Math.max(24, pos.y - pos.size * 0.9 - 28 * (age - 0.2));
        ctx.fillStyle = '#231e24';
        ctx.fillText(row.value, pos.x + 2, py + 2);
        ctx.fillStyle = row.good ? '#a7ffc2' : '#fff5c5';
        ctx.fillText(row.value, pos.x, py);
      }
    }
  }

  function startLoop() {
    if (closed || !win?.requestAnimationFrame) return;
    if (!frame) frame = win.requestAnimationFrame(renderFrame);
  }

  function render(next, extras = {}) {
    if (closed) return;
    model = next;
    ensureUnits(next);
    if (!extras.keepVisualHp) {
      visualHp = new Map(next.units.map((unit) => [unit.slot, unit.hp]));
    }
    const locked = extras.locked === true;
    renderOrder(next);
    renderFocus(next);
    renderIndicators(next, locked);
    renderButtons(next, locked);
    renderRecovery(extras.recovery ?? null);
    if ($('actor')) $('actor').hidden = next.phase === 'result';
    if (next.actor) {
      portrait($('icon'), next.actor);
      if ($('name')) $('name').textContent = unitTitle(next.actor);
    }
    if (extras.heading || extras.message) say(extras.heading ?? '', extras.message ?? '');
    else if (next.phase === 'result') {
      const won = next.result?.outcome === 'victory';
      say(won ? 'Victory' : 'Defeat', won ? 'The path ahead is clear.' : 'Your party can no longer fight.');
    } else if (next.actor?.side === 'enemy') {
      say(`Unrooted / ${next.actor.name}`, extras.enemyMessage ?? `${next.actor.name} is acting.`);
    } else if (next.target) {
      say(`Target / ${unitTitle(next.target)}`, next.skillAffordable
        ? `Special ready / ${next.special.hint}.`
        : 'Strike or Guard to gain 1 focus. A special move costs 2.');
    }
    startLoop();
  }

  function playEvents(events, beforeUnits, afterModel) {
    const destinations = [];
    const result = [];
    let heal = false;
    for (const event of events ?? []) {
      if (event.type === 'heal') {
        heal = true;
        destinations.push(event.slot);
        result.push({ slot: event.slot, value: `+${event.amount}`, good: true });
      } else if (event.type === 'damage') {
        destinations.push(event.slot);
        result.push({ slot: event.slot, value: `-${event.amount}` });
      }
    }
    if (beforeUnits) {
      visualHp = new Map(beforeUnits.map((unit) => [unit.slot, unit.hp]));
    }
    flash = {
      start: typeof win?.performance?.now === 'function' ? win.performance.now() : Date.now(),
      actorSlot: afterModel?.lastAction?.actorSlot ?? model?.actorSlot,
      heal,
      destinations,
      result,
    };
    model = afterModel ?? model;
    if (model) renderIndicators(model, true);
    startLoop();
  }

  function settleVisuals(next) {
    flash = null;
    visualHp = new Map((next?.units ?? []).map((unit) => [unit.slot, unit.hp]));
    if (next) render(next, { locked: next.phase === 'result' || next.actor?.side === 'enemy' });
  }

  function pause() {
    if (frame && win?.cancelAnimationFrame) win.cancelAnimationFrame(frame);
    frame = 0;
    flash = null;
  }

  function destroy() {
    closed = true;
    flash = null;
    if (frame && win?.cancelAnimationFrame) win.cancelAnimationFrame(frame);
    frame = 0;
    marks.clear();
    labels.clear();
    root.replaceChildren();
    root.classList.remove('ra-battle');
    root.hidden = true;
  }

  return {
    render,
    pause,
    playEvents,
    settleVisuals,
    say,
    destroy,
    setHandlers(next) { handlers = next ?? {}; },
    readTokens,
    getRoot: () => root,
    short,
  };
}
