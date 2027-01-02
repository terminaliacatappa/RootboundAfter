import {createScenery} from './scenery.mjs';
import {floorMask} from './bounds.mjs';
// RA-08 landscape. Ground, canopy, ruins and landmark props follow the Old Footpath painter.
import {W, H, clamp} from './world.mjs';
import {inClearing, inTrail, inRoad, onWalkable, roadDistance} from '../ra-08/rooms.mjs';

const {sin, cos, round, floor, PI} = Math;
const ink = '#132e2c', dark = '#283d31', bark = '#563831', sun = '#f9d47c', rust = '#b4532b';

function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas;
}

function inRoom(layout, x, y, pad = 0) {
  return inClearing(layout, x, y, pad);
}
function inHall(layout, x, y, pad = 0) {
  return inTrail(layout, x, y, pad);
}
function onPath(layout, x, y) {
  return onWalkable(layout, x, y, -10) || onApproach(layout, x, y) || inRoad(layout, x, y, -8);
}
function onApproach(layout, x, y) {
  const trail = layout.rooms.find(r => r.id === 'trailhead');
  const look = layout.rooms.find(r => r.id === 'lookout');
  if (trail && Math.abs(x - trail.x) < 52 && y > trail.bottom - 10 && y < H - 36) return true;
  if (look && Math.abs(x - look.x) < 52 && y < look.top + 10 && y > 250) return true;
  return false;
}

function hallLookOf(hall) {
  const id = hall.id || '';
  if (id.includes('shelter') && id.includes('trailhead')) return {palette:'earth', bias:1.2, fleck:0x5a8e3c, fleckAt:0.84};
  if (id.includes('yard') && id.includes('trailhead')) return {palette:'earth', bias:-0.4, fleck:0xc46a2a, fleckAt:0.86};
  if (id.includes('bunker') && id.includes('yard')) return {palette:'stone', bias:-0.8, fleck:0xc9b991, fleckAt:0.85};
  if (id.includes('pump') && id.includes('shelter')) return {palette:'earth', bias:-1.1, fleck:0x3e6a62, fleckAt:0.83};
  if (id.includes('lookout')) return {palette:'earth', bias:1.4, fleck:0xd4b56e, fleckAt:0.88};
  if (id.includes('secret')) return {palette:'earth', bias:0.2, fleck:0x4c8339, fleckAt:0.8};
  if (id.includes('basin')) return {palette:'stone', bias:-0.5, fleck:0x68c8b7, fleckAt:0.86};
  if (id.includes('yard') && id.includes('shelter')) return {palette:'stone', bias:0.1, fleck:0xb0a684, fleckAt:0.87};
  return {palette:'earth', bias:0, fleck:0, fleckAt:2};
}

function buildSurface(layout) {
  const surface = new Uint8Array(W * H);
  const hallAt = (x, y) => {
    let best = -1, bestD = 1e9;
    for (let i = 0; i < layout.halls.length; i++) {
      const hall = layout.halls[i];
      const radius = (hall.width || 50) / 2 + 8;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [px, py] of hall.points) {
        if (px < minX) minX = px; if (py < minY) minY = py;
        if (px > maxX) maxX = px; if (py > maxY) maxY = py;
      }
      if (x < minX - radius || x > maxX + radius || y < minY - radius || y > maxY + radius) continue;
      for (let s = 1; s < hall.points.length; s++) {
        const a = hall.points[s - 1], b = hall.points[s];
        const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len));
        const d = Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return {best, bestD};
  };
  const courtAt = (x, y) => layout.rooms.some(room => {
    if (x < room.left - 16 || x > room.right + 16 || y < room.top - 16 || y > room.bottom + 16) return false;
    return (room.lobes || []).some(lobe => {
      const nx = (x - lobe.x) / Math.max(8, lobe.rx - 4);
      const ny = (y - lobe.y) / Math.max(8, lobe.ry - 4);
      return nx * nx + ny * ny <= 1.12;
    });
  });
  for (let y = 250; y < H - 36; y += 4) {
    for (let x = 36; x < W - 36; x += 4) {
      let v = 0;
      if (courtAt(x, y)) v = 2;
      else {
        const hall = hallAt(x, y);
        if (hall.best >= 0 && hall.bestD < (layout.halls[hall.best].width || 50) / 2 + 2) v = 10 + hall.best;
      }
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const yy = y + j, xx = x + i;
        if (yy < H && xx < W) surface[yy * W + xx] = v;
      }
    }
  }
  return surface;
}
export function paintLandscape(layout) {
  let seed = 7207;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const r = n => floor(rand() * n), pick = a => a[r(a.length)];
  const stream=createScenery(), items=[];
  let c=stream.painter;
  function box(x, y, w, h, k) { c.fillStyle = k; c.fillRect(round(x), round(y), round(w), round(h)); }
  function line(x, y, u, v, k, w = 1) {
    const n = Math.ceil(Math.max(1, Math.abs(u - x), Math.abs(v - y)));
    c.fillStyle = k;
    for (let i = 0; i <= n; i++) c.fillRect(round(x + (u - x) * i / n), round(y + (v - y) * i / n), w, w);
  }
  function oval(x, y, a, b, k) {
    for (let j = -b; j <= b; j++) {
      const d = round(a * Math.sqrt(1 - j * j / (b + 0.4) ** 2));
      box(x - d, y + j, d * 2 + 1, 1, k);
    }
  }
  function surface(w, h, fn) {
    const old = c, tile = sheet(w, h);
    c = tile.getContext('2d');
    fn();
    c = old;
    return tile;
  }
  function put(tile, x, y, foot) { items.push({tile, x, y, foot}); }
  function shadow(x, y, size) {
    oval(x - 7, y + 2, size + 6, round(size * 0.3), '#102e2a4a');
    oval(x, y, size, round(size * 0.21), '#14272280');
  }

  const random = Float32Array.from({length: 65536}, () => rand() - 0.5);
  function noise(x, y) {
    const i = floor(x), j = floor(y), u = x - i, v = y - j, k = i + 256 * j;
    return (random[k & 65535] * (1 - u) + random[(k + 1) & 65535] * u) * (1 - v)
      + (random[(k + 256) & 65535] * (1 - u) + random[(k + 257) & 65535] * u) * v;
  }
  const hex = s => s.split(' ').map(v => parseInt(v, 16));
  const lawn = hex('163c32 1e4c36 275c38 34703a 45803c 5a8e3c 74a03e 8eb044 a8c048 c0cc58');
  const asphalt = hex('2a3330 343c38 3e4742 4a5248 585e50 676c58 787866 8a8770 9c9578 b0a684');
  const earth = hex('4a4330 5c5234 6e5e38 7d6840 8d7546 a1844e b49458 c4a462 d4b56e e4c67c');
  const blocked = floorMask(layout);
  const ground = buildSurface(layout);
  const hallLook = layout.halls.map(hallLookOf);
  // Sample the road centreline once per eight pixels. Pixel grain is local
  // to the tile so a return trip does not depend on traversal order.
  function renderTile(ctx,left,top,w,h){
    let local=(left*9239+top*7907+17)>>>0;
    const grain=()=>((local=Math.imul(local,1664525)+1013904223>>>0)/4294967296);
    const pix=ctx.createImageData(w,h);
    for(let y=top;y<top+h;y++){
      let road0=roadDistance(layout,left,y),road1;
      for(let x=left;x<left+w;x++){
        const k=((y-top)*w+x-left)*4;
        if((x-left)%8===0){road0=road1??road0;road1=roadDistance(layout,x+8,y);}
        const small=noise(x/16,y/8),big=noise(x/106,y/63),fine=noise(x/5,y/3);
        const light=big*5+noise(x/43,y/20)*3+small*2+fine+grain()*.7;
        const road=road0+(road1-road0)*((x-left)%8)/8+small*10+fine*6;
        const kind=ground[y*W+x]||0;
        const walk=x>=40&&x<=W-40&&y>=260&&y<=H-45&&!blocked[y*W+x];
        const onRoad=road<52 && y>268;
        const court=kind===2;
        const hall=kind>=10?hallLook[kind-10]:null;
        const path=walk || court || hall || onRoad;
        const paint=path && onRoad && !court && !hall && (Math.abs(road-46)<1.4 || road<1.7 && y%56<18) && grain()>.22;
        let palette=lawn, idxBias=0, open=path;
        if(!path){ palette=lawn; open=false; }
        else if(paint){ palette=asphalt; idxBias=3; }
        else if(onRoad && !hall){ palette=asphalt; }
        else if(court){ palette=asphalt; idxBias=0.4; }
        else if(hall){
          palette=hall.palette==='stone'?asphalt:earth;
          idxBias=hall.bias;
          if(hall.fleck && grain()>hall.fleckAt){
            const rgb=hall.fleck;
            pix.data[k]=rgb>>16;pix.data[k+1]=rgb>>8&255;pix.data[k+2]=rgb&255;pix.data[k+3]=255;
            continue;
          }
        } else palette=earth;
        const idx=clamp(floor(4.4+light*(open?.7:1)+idxBias+(paint?3:open?0:-.5)),0,9);
        const rgb=palette[idx];
        pix.data[k]=rgb>>16;pix.data[k+1]=rgb>>8&255;pix.data[k+2]=rgb&255;pix.data[k+3]=255;
      }
    }
    ctx.putImageData(pix,0,0);
  }
  for (const room of layout.rooms) {
    for (let i = 0; i < 16; i++) {
      let x = room.x + (rand() - 0.5) * room.w * 0.52;
      let y = room.y + (rand() - 0.5) * room.h * 0.52;
      if (!inClearing(layout, x, y, -18)) continue;
      for (let j = 0; j < 3 + r(5); j++) {
        const u = x + r(13) - 6, v = y + r(7) - 2;
        line(x, y + 1, u, v + 1, '#d4bc7a88');
        line(x, y, u, v, '#142422cc');
        if (r(3) === 0) box(x - 1, y - 1, 3, 2, '#5d7d3c');
        x = u; y = v;
      }
    }
  }
  for (let i = 0; i < 2400; i++) {
    const y = 270 + r(H - 270), x = r(W);
    if (!inRoad(layout, x, y, 18) && !inClearing(layout, x, y, 4) && !inHall(layout, x, y, 6)) continue;
    box(x, y, r(3) + 1, 2, pick(['#c46a2a', '#d8a84a', '#8a9a3c', '#5c3a2c', '#d8cc90', '#3d6840']));
    box(x - 1, y + 2, 3, 1, '#142a2a55');
  }
  for (let y = 250; y < H; y++) {
    const north = clamp((720 - y) / 470, 0, 1);
    const south = clamp((y - (H-380)) / 760, 0, 1);
    if (north > 0) { c.fillStyle = `rgba(126,176,168,${(north * 0.16).toFixed(3)})`; c.fillRect(0, y, W, 1); }
    if (south > 0) { c.fillStyle = `rgba(18,42,34,${(south * 0.10).toFixed(3)})`; c.fillRect(0, y, W, 1); }
  }
  for (let i = 0; i < 7000; i++) {
    const x = r(W), y = 250 + r(H - 250);
    if (onPath(layout, x, y)) continue;
    box(x, y, 1 + r(3), 1, pick(['#d8e27a33', '#17352a38', '#1a3d2c32']));
  }
  paintHarbour();

  const palettes = [
    ['#0b2a28', '#12382c', '#1b4e32', '#2d6a38', '#4a8638', '#7aa03a', '#b4cc4c'],
    ['#102c28', '#164032', '#245c34', '#3f7834', '#649438', '#9cb43a', '#d6d45a'],
    ['#0e322c', '#185040', '#276844', '#3c8440', '#6aa444', '#a4c850', '#e0e070'],
  ];
  function bush(x, y, s, p = pick(palettes)) {
    oval(x, y + 1, s, round(s * 0.48), p[0]);
    for (let i = 0; i < s * 5; i++) {
      const a = rand() * 6.28, l = Math.sqrt(rand()), dx = cos(a) * l * s, dy = sin(a) * l * s * 0.52;
      const k = clamp(floor(2.4 + (dx - dy * 2.1) / s + r(3) - 1), 0, 5);
      const u = x + dx, v = y + dy;
      box(u - 2, v, 5, 3, p[k]); box(u - 1, v - 1, 4, 2, p[k + 1]); box(u + 2, v - 2, 2, 1, p[Math.min(6, k + 2)]);
    }
  }
  function fern(x, y, s) {
    for (let j = 0; j < 14; j++) {
      const dx = (rand() - 0.5) * s * 2, h = s * (0.34 + rand() * 0.7), col = pick(['#4c8339', '#99bd3b', '#266038', '#649d3a']);
      for (let k = 0; k < 16; k++) {
        const t = k / 15, u = x + dx * t, v = y - h * t * (1.85 - t * 1.25);
        box(u, v, k < 11 ? 3 : 2, 3, ink); box(u + 1, v, 1, 2, col);
        if (k % 3 === 1) box(u + (dx < 0 ? -2 : 2), v, 2, 1, col);
      }
    }
  }
  function creeper(x, y, h) {
    for (let i = 0; i < h; i++) {
      x += r(3) - 1; box(x, y + i, 1, 2, '#233f29');
      if (r(3) === 0) box(x - 2 + r(4), y + i, 3, 2, pick(['#508332', '#b1bd49', '#396630']));
    }
  }
  function blade(x, y, dx, dy, bow, w, light, greens) {
    const length = Math.ceil((Math.abs(dx) + Math.abs(dy) + bow) * 1.4);
    for (let j = 0; j <= length; j++) {
      const t = j / length, X = x + dx * t, Y = y + dy * t - 4 * bow * t * (1 - t);
      const angle = Math.atan2(dy + 4 * bow * (2 * t - 1), dx);
      const rad = Math.max(0, round(w * (1 - t * t)));
      const b = clamp(light + floor(2 * sin(t * PI)) - (t < 0.2 ? 1 : 0), 0, greens.length - 1);
      for (let k = -rad; k <= rad; k++) {
        const col = Math.abs(k) === rad ? ink : greens[clamp(b + (k === 0 ? 1 : k > 0 ? 0 : -1), 0, greens.length - 1)];
        box(X - k * sin(angle), Y + k * cos(angle), 1, 1, col);
      }
    }
  }
  const shrubs = Array.from({length: 10}, (_, i) => surface(92, 68, () => {
    bush(46, 43, 16 + r(16), palettes[i % 3]); fern(34, 54, 12 + r(12));
    if (i % 3 === 1) for (let j = 0; j < 9; j++) box(28 + r(30), 28 + r(12), 3, 2, pick(['#e8a044', '#d45a28', '#ead27a']));
  }));
  function rainTree(seedOff, wide) {
    return surface(wide ? 268 : 228, wide ? 236 : 210, () => {
      const cx = wide ? 134 : 114, foot = wide ? 214 : 190;
      for (let j = 0; j < 8; j++) {
        const x = cx + r(54) - 27;
        line(x, foot + r(5), cx - 2, foot - 36, bark, 5); line(x + 1, foot, cx - 1, foot - 36, '#a17449', 1);
      }
      for (let j = 0; j < 18; j++) line(cx - 10 + j, foot - 1, cx - 16 + j, foot - 118, [ink, '#402e27', '#604232', '#865438'][r(4)], 2);
      box(cx - 8, foot - 120, 16, 8, '#3a2a24');
      for (let j = 0; j < 11; j++) {
        const x = 22 + r(wide ? 220 : 180), y = 48 + r(62);
        line(cx, foot - 78, x, y, bark, 5); line(cx, foot - 79, x, y, '#795337', 2);
        if (j % 2) creeper(x, y, 18 + r(28));
      }
      const p = palettes[seedOff % 3];
      for (let j = 0; j < 48; j++) {
        const angle = rand() * PI * 2, q = Math.sqrt(rand());
        bush(cx + cos(angle) * q * (wide ? 92 : 78), 72 + sin(angle) * q * (wide ? 50 : 42), 16 + r(12), p);
      }
      fern(cx + 8, foot + 2, 18);
    });
  }
  function palmTree() {
    return surface(168, 214, () => {
      const greens = ['#0e3525', '#1a4a2c', '#2d6a34', '#45843a', '#6aa044', '#97b83e', '#c3d45c'];
      for (let i = 0; i < 18; i++) box(62 + r(40), 196 + r(8), 10 + r(12), 2, '#163f29');
      for (let y = 198; y > 78; y--) {
        const lean = round((198 - y) * 0.08);
        box(80 + lean, y, 9, 1, ink); box(81 + lean, y, 6, 1, y % 4 ? '#7a5234' : '#4a3428'); box(86 + lean, y, 2, 1, '#c49252');
      }
      for (const [dx, dy, b] of [[-52, -8, 3], [48, -10, 4], [-38, -28, 2], [36, -30, 3], [-18, -40, 2], [16, -42, 4], [-58, 10, 5], [54, 8, 5], [-8, -18, 3], [10, 6, 4]]) {
        blade(90, 78, dx, dy, 10 + r(8), 3, b, greens);
      }
      oval(90, 86, 7, 5, '#6a3a22'); oval(92, 88, 4, 3, '#c45a22');
    });
  }
  function understory() {
    return surface(150, 128, () => {
      for (let j = 0; j < 5; j++) line(70 + r(16) - 8, 118, 74, 86, bark, 3);
      for (let j = 0; j < 22; j++) {
        const angle = rand() * PI * 2, q = Math.sqrt(rand());
        bush(74 + cos(angle) * q * 48, 58 + sin(angle) * q * 28, 12 + r(10), palettes[r(3)]);
      }
      fern(78, 120, 16);
    });
  }
  const trees = [rainTree(0, false), rainTree(1, true), rainTree(2, false), rainTree(0, true), palmTree(), understory(), rainTree(1, false)];
  const almond = surface(304, 258, () => {
    if (typeof drawKetapang === 'function') drawKetapang(c, 152, 231, 1.06, false);
    else bush(152, 160, 70);
  });

  for (let y = 270; y < H; y += 20) {
    for (let x = 10; x < W; x += 20) {
      const u = x + r(17) - 8, v = y + r(17) - 8;
      if (!blocked[v*W+u] || onPath(layout, u, v) || inRoom(layout, u, v, 8) || inHall(layout, u, v, 6) || inRoad(layout, u, v, 4)) continue;
      const nearCourt = inRoom(layout, u, v, 70) || inHall(layout, u, v, 40) || inRoad(layout, u, v, 36);
      const k = r(nearCourt ? 5 : 9);
      if (k < 3 && !inHall(layout, u, v, 38) && !inRoad(layout, u, v, 26) && !onPath(layout, u, v - 10)) fern(u, v, 12 + r(9));
      if (k === 3 && !inHall(layout, u, v, 42) && !inRoad(layout, u, v, 22)) put(pick(shrubs), u, v, 50);
      if (k === 4 && nearCourt && !inRoom(layout, u, v - 75, 20) && !inHall(layout, u, v - 40, 56) && !inHall(layout, u, v, 118) && !inRoad(layout, u, v, 28))
        put(trees[5], u, v, 118);
    }
  }
  for (let y = 350; y < H; y += 87) {
    for (let x = 25; x < W; x += 85) {
      const u = x + r(40), v = y + r(27);
      if (u >= W || v >= H || onPath(layout, u, v) || inRoom(layout, u, v, 110) || inHall(layout, u, v, 190) || inRoad(layout, u, v, 48)) continue;
      let covers = false;
      for (let dy = 8; dy <= 236 && !covers; dy += 14) {
        for (const dx of [-168, -140, -112, -84, -56, -28, 0, 28, 56, 84, 112, 140, 168]) {
          if (onPath(layout, u + dx, v - dy) || inRoom(layout, u + dx, v - dy, -8) || inHall(layout, u + dx, v - dy, 48) || inRoad(layout, u + dx, v - dy, 22))
            covers = true;
        }
      }
      if (covers) continue;
      shadow(u, v, 45); put(trees[r(3)], u, v, 190);
    }
  }
  for (const room of layout.rooms) {
    const y = room.bottom + 36;
    const sides = room.id === 'secret' ? [-1, 1] : [1, -1];
    for (const side of sides) {
      const x = room.x + side * (room.w / 2 + 78);
      if (x < 50 || x > W - 50 || onPath(layout, x, y) || inHall(layout, x, y, 24) || inRoad(layout, x, y, 18)) continue;
      let covers = false;
      for (let dy = 0; dy <= 230 && !covers; dy += 16) {
        for (let dx = -152; dx <= 152 && !covers; dx += 24) {
          if (inHall(layout, x + dx, y - dy, 16) || inRoad(layout, x + dx, y - dy, 12) || onApproach(layout, x + dx, y - dy))
            covers = true;
        }
      }
      if (covers) continue;
      shadow(x, y, 40); put(almond, x, y, 231);
      break;
    }
  }

  function concrete(x, y, w, h) {
    box(x, y, w, h, ink); box(x + 2, y + 1, w - 4, h - 3, '#79765b'); box(x + 2, y + 1, w - 4, 3, '#c9b991');
    box(x + 2, y + 5, 4, h - 7, '#534f3c');
    for (let i = 0; i < w * h / 15; i++) box(x + 2 + r(w - 5), y + 2 + r(h - 4), 1 + r(3), 1, pick(['#283d2d82', '#faf0bc55']));
  }
  function sign(x, y, label) {
    box(x - 3, y - 32, 6, 33, ink); box(x - 2, y - 32, 3, 31, '#ac6735');
    const w = label.length * 6 + 13;
    box(x - w / 2, y - 36, w, 17, ink); box(x - w / 2 + 2, y - 34, w - 4, 13, '#285a48');
    box(x - w / 2 + 2, y - 35, w - 4, 1, sun);
    c.fillStyle = '#fff3bb'; c.font = 'bold 9px monospace'; c.textAlign = 'center'; c.fillText(label, x, y - 25);
  }
  function windowPane(x, y, w, h) {
    box(x, y, w, h, ink); box(x + 2, y + 2, w - 4, h - 4, '#2e5151');
    for (let i = 2; i < h - 4; i++) box(x + 2, y + i, w - 4, 1, '#47756a');
    for (let j = 1; j < 4; j++) line(x + 3 + j * 3, y + h - 5, x + 11 + j * 3, y + 3, '#c9ecbc78');
  }
  function paw(x, y) {
    box(x, y, 3, 2, '#3a3428aa'); box(x - 2, y - 2, 2, 2, '#3a342888'); box(x + 3, y - 2, 2, 2, '#3a342888');
    box(x, y - 3, 2, 2, '#3a342888');
  }

  for (const site of layout.sites) {
    const kind = site.id;
    const w = kind === 'lookout' ? 46 : kind === 'shelter' ? 69 : kind === 'van' ? 54 : 91;
    shadow(site.x, site.y + 28, w);
    const tile = surface(kind === 'lookout' ? 320 : 276, kind === 'lookout' ? 220 : 194, () => {
      c.translate(kind === 'lookout' ? 160 : 138, kind === 'lookout' ? 176 : 154);
      if (kind === 'van') {
        for (const a of [-34, 30]) { oval(a, -6, 12, 12, ink); oval(a, -6, 8, 8, bark); oval(a, -6, 4, 4, '#98957e'); }
        box(-54, -50, 95, 40, ink); box(-55, -36, 111, 26, ink);
        box(-52, -48, 90, 36, '#cd6534'); box(-52, -33, 105, 19, rust);
        for (let i = 0; i < 15; i++) box(38, -48 + i, 2 + i, 1, '#df8c44');
        box(-50, -48, 82, 3, '#f0b86a'); box(-52, -29, 103, 5, '#dfc17b');
        for (const u of [-48, -21, 9]) windowPane(u, -44, 25, 15);
        line(37, -43, 44, -32, ink, 3); box(4, -46, 2, 33, bark);
        box(22, -26, 6, 2, ink); box(48, -28, 6, 6, sun); box(-53, -25, 4, 6, '#ff642b');
        box(40, -15, 18, 4, '#899182');
        for (let i = 0; i < 65; i++) box(r(92) - 50, -23 + r(9), 3, 1, pick([bark, rust, '#f2964c']));
        bush(-28, -49, 20); bush(-6, -47, 11); creeper(-19, -47, 31); creeper(4, -48, 15);
        fern(-47, 0, 25); fern(24, 3, 14);
      } else if (kind === 'lookout') {
        oval(0, 6, 118, 16, '#1a3330aa');
        for (let i = 0; i < 18; i++) {
          const sx = -108 + i * 12 + r(5), sy = -6 - r(4);
          box(sx, sy, 11 + r(8), 7 + r(3), ink);
          box(sx + 1, sy + 1, 10 + r(6), 5 + r(2), pick(['#8a8464', '#7a7658', '#96906c', '#6e6c52']));
          box(sx + 1, sy + 1, 8, 1, '#d2c48c');
        }
        concrete(-112, -58, 46, 22); concrete(-58, -62, 38, 26); concrete(-12, -56, 28, 20);
        concrete(24, -61, 42, 25); concrete(74, -57, 40, 21);
        for (const px of [-96, -48, 0, 48, 96]) { box(px - 2, -84, 5, 28, ink); box(px - 1, -84, 3, 26, '#5c5a46'); }
        box(-108, -86, 216, 4, ink); box(-106, -85, 212, 2, '#d0be86');
        sign(0, -16, 'SERAPONG');
        bush(-108, -36, 18); bush(110, -32, 16); fern(-118, -4, 24); fern(116, -2, 22);
      } else if (kind === 'shelter') {
        for (const i of [-56, 0, 56]) concrete(i - 4, -68, 9, 68);
        for (let i = 0; i < 3; i++) box(-48, -26 + i * 5, 91, 4, '#8d5538');
        box(-50, -17, 97, 5, ink); box(-49, -17, 95, 2, '#dc9652');
        box(12, -59, 36, 32, ink); box(15, -56, 30, 26, '#e5c683');
        concrete(-73, -77, 146, 13); box(-71, -68, 141, 3, '#26665d');
        sign(-54, -19, 'BUS');
        bush(36, -79, 19); creeper(27, -75, 30); fern(63, 2, 26);
      } else {
        const ht = kind === 'bunker' ? 54 : 85;
        box(-w, -ht, w * 2, ht, ink);
        for (let j = 0; j < ht / 8; j++) for (let i = 0; i < 11; i++) box(-w + i * 18 + j % 2 * 4, -ht + j * 8, 17, 7, pick(['#464f42', '#535843', '#61604c']));
        if (kind === 'bunker') {
          concrete(-42, -45, 84, 45); box(-33, -38, 66, 37, '#122324');
          for (let i = 0; i < 4; i++) concrete(-36 - i * 4, -5 + i * 5, 72 + i * 8, 6);
          fern(44, 5, 31);
        } else {
          for (const [dy, k] of [[0, ink], [-3, '#8d472e'], [-8, '#ca6c35'], [-11, '#efb365']]) box(-100, -7 + dy, 178, 6, k);
          oval(15, -14, 12, 12, ink); oval(15, -14, 10, 10, rust);
          line(15, -24, 15, -4, '#ee7641', 2); line(5, -14, 25, -14, '#ee7641', 2);
        }
        concrete(-w - 4, -ht - 8, w * 2 + 8, 13);
        for (let i = 0; i < 14; i++) bush(r(w * 2) - w, -ht - 8, 8 + r(13));
        fern(-w + 8, 5, 32); fern(w - 7, 2, 37);
      }
    });
    put(tile, site.x, site.y + 28, kind === 'lookout' ? 176 : 154);
  }

  const signLabel = {
    trailhead: 'TRAIL', yard: 'VAN', shelter: 'BUS', bunker: 'BUNKER',
    pump: 'PUMP', lookout: 'LOOKOUT', secret: 'SIDE', basin: 'CACHE',
  };
  const nearestRoom = (x, y) => layout.rooms.reduce((best, room) =>
    Math.hypot(room.x - x, room.y - y) < Math.hypot(best.x - x, best.y - y) ? room : best);
  const degree = Object.fromEntries(layout.rooms.map(room => [room.id, 0]));
  for (const hall of layout.halls) {
    const from = nearestRoom(hall.points[0][0], hall.points[0][1]);
    const to = nearestRoom(hall.points.at(-1)[0], hall.points.at(-1)[1]);
    degree[from.id]++; degree[to.id]++;
  }
  const placedSigns = [];
  for (const hall of layout.halls) {
    const start = hall.points[0], end = hall.points[hall.points.length - 1];
    const from = nearestRoom(start[0], start[1]), to = nearestRoom(end[0], end[1]);
    // One sign at a fork mouth, not a pair on every connecting trail.
    const fork = id => degree[id] >= 3 || id === 'trailhead' || id === 'lookout';
    const room = fork(from.id) ? from : fork(to.id) ? to : from;
    const dest = room.id === from.id ? to : from;
    if (!fork(room.id) && placedSigns.length) continue;
    const dx = dest.x - room.x, dy = dest.y - room.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    let chosen = null;
    for (const side of [1, -1]) {
      const x = room.x + dx * 0.22 + nx * 42 * side;
      const y = room.y + dy * 0.22 + ny * 42 * side;
      if (x < 64 || x > W - 64 || y < 300 || y > H - 56) continue;
      if (layout.sites.some(site => Math.hypot(site.x - x, site.y - y) < 92)) continue;
      if (placedSigns.some(prev => Math.hypot(prev.x - x, prev.y - y) < 58)) continue;
      chosen = {x, y};
      break;
    }
    if (!chosen) continue;
    placedSigns.push(chosen);
    const arrow = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '>' : '<') : (dy > 0 ? 'v' : '^');
    const label = `${arrow} ${signLabel[dest.id] || dest.name}`;
    shadow(chosen.x, chosen.y, 13);
    put(surface(92, 44, () => sign(46, 41, label)), chosen.x, chosen.y, 41);
  }
  for (const room of layout.rooms) {
    if (degree[room.id] < 3 && room.id !== 'trailhead') continue;
    const x = room.x + (room.id === 'trailhead' ? 0 : 18);
    const y = room.y + (room.id === 'lookout' ? 28 : -8);
    if (layout.sites.some(site => Math.hypot(site.x - x, site.y - y) < 40)) continue;
    shadow(x, y + 6, 16);
    put(surface(52, 40, () => {
      box(8, 26, 34, 8, ink); box(10, 24, 30, 8, '#7a7658');
      box(12, 18, 16, 8, ink); box(13, 17, 14, 8, '#8a8464');
      box(26, 16, 14, 8, ink); box(27, 15, 12, 8, '#96906c');
      box(16, 12, 12, 6, ink); box(17, 11, 10, 6, '#c9b991');
      box(18, 12, 4, 2, '#d2c48c');
    }), x, y + 10, 30);
  }

  for (let i = 0; i < 280; i++) {
    const room = layout.rooms[r(layout.rooms.length)];
    const x = room.x + (rand() - 0.5) * room.w * 0.7;
    const y = room.y + (rand() - 0.5) * room.h * 0.7;
    if (!inClearing(layout, x, y, -28)) continue;
    if (layout.sites.some(s => Math.hypot(s.x - x, s.y - y) < 48)) continue;
    box(x, y, 2 + r(4), 1, pick(['#d8e27a33', '#1a2c2aa8', '#cbb27a55', '#3a342866']));
  }
  for (const hazard of layout.hazards) {
    oval(hazard.x, hazard.y, hazard.r, hazard.r * 0.4, '#2a555888');
    oval(hazard.x + 2, hazard.y, hazard.r * 0.5, 2, '#68c8b766');
  }
  for (let i = 0; i < 420; i++) {
    const room = layout.rooms[r(layout.rooms.length)];
    const side = r(2) ? 1 : -1;
    const x = room.x + side * (room.w / 2 + 8 + r(28));
    const y = room.top + r(room.h);
    if (onPath(layout, x, y) || layout.sites.some(s => Math.hypot(s.x - x, s.y - y) < 52)) continue;
    if (r(3) === 0) { box(x, y, 4, 2, '#c4a050'); box(x + 2, y + 1, 3, 1, '#8a6a30'); }
    else if (r(3) === 1) { line(x, y, x + side * (8 + r(10)), y + 4 + r(6), bark, 2); }
    else { box(x, y, 5, 2, '#2d5a38'); box(x + 1, y - 1, 3, 1, '#4c8339'); }
  }
  for (let i = 0; i < 28; i++) {
    const hall = layout.halls[r(layout.halls.length)];
    const side = r(2) ? 1 : -1;
    const along = hall.points[r(2) ? 1 : 2];
    const x = along[0] + side * ((hall.width || 50) / 2 + 18 + r(16));
    const y = along[1] + r(18) - 9;
    if (onPath(layout, x, y) || inRoom(layout, x, y, 4)) continue;
    const tall = 10 + r(10);
    box(x, y - tall, 2, tall, '#1a3a28');
    box(x - 3, y - tall + 2, 7, 3, pick(['#d4542a', '#e8a034', '#c43a28']));
    box(x - 1, y - tall, 4, 2, '#f0d070');
  }
  items.sort((a, b) => a.y - b.y);
  return stream.finish(renderTile,items);

  function paintHarbour() {
    const sky = ['#6eb8c4', '#7ec4c8', '#92d0c8', '#a8dcc8', '#c0e4c4', '#d6e8bc', '#eadfb0', '#f6e6b4'];
    for (let i = 0; i < 8; i++) {
      box(0, i * 12, W, 12, sky[i]);
      if (i) for (let y = -2; y <= 2; y++) for (let x = 0; x < W; x += 3) {
        if ((x * 37 + y * 73 + W) % 11 < 5 - y) box(x, i * 12 + y, 3, 1, sky[i - 1]);
      }
    }
    function tower(x, y, w, col, lit, glass) {
      box(x, y, w, 172 - y, col); box(x + w - 5, y, 5, 172 - y, lit); box(x, y, w, 1, lit);
      for (let j = y + 4; j < 168; j += 5) for (let i = x + 2; i < x + w - 5; i += 4) box(i, j, 2, 3, r(5) ? glass : lit);
    }
    for (let i = 0; i < 28; i++) tower(30 + i * 46 + r(10), 108 + r(18), 16 + r(10), '#9ec8bc', '#d0e4cc', '#86b4ae');
    for (let i = 0; i < 22; i++) tower(48 + i * 56 + r(12), 92 + r(16), 18 + r(12), '#6aa49c', '#b4d0b4', '#548e8c');
    box(0, 172, W, 56, '#3a908c');
    for (let i = 0; i < 1800; i++) box(r(W), 172 + r(54), 1 + r(14), 1, pick(['#a2d7b3', '#d6eab5', '#377e80', '#529085', '#68c8b7']));
    for (let j = 0; j < 3; j++) for (let x = 0; x < W; x += 9) oval(x, 228 + j * 10, 16, 5 + r(9), ['#3c7860', '#245846', ink][j]);
    for (let x = 0; x < W; x += 32) { box(x, 242, 31, 16, '#525748'); box(x, 241, 31, 4, '#c9b684'); }
  }
}

export function drawPlant(g, enemy, px, py, warn, time, reduced) {
  const sway = reduced ? 0 : Math.sin(time * 3 + enemy.x) * (0.4 + warn) * 3;
  g.save();
  g.translate(px + sway, py);
  g.fillStyle = '#10241ccc';
  g.beginPath(); g.ellipse(0, 4, 26 + warn * 10, 9 + warn * 3, 0, 0, 7); g.fill();
  if (typeof drawUnrooted === 'function') {
    const dir = enemy.facingX < 0 ? -1 : 1;
    const size = 86 + warn * 10;
    const lift = warn * (enemy.variant === 'charge' ? 10 : enemy.variant === 'burrow' ? 8 : 12);
    if (warn > 0.08) {
      g.fillStyle = '#07140fcc';
      g.beginPath(); g.ellipse(0, 2, 36 + warn * 10, 13 + warn * 4, 0, 0, 7); g.fill();
    }
    drawUnrooted(g, enemy.kind, 0, 10 - lift, size, time, dir);
    if (enemy.variant === 'charge' && warn > 0.2) {
      g.fillStyle = '#d8f08a'; g.fillRect(-18, -18 - lift, 4, 10); g.fillRect(14, -16 - lift, 4, 10);
    } else if (enemy.variant === 'burrow' && warn > 0.2) {
      g.fillStyle = '#6b4a32'; g.fillRect(-18, 1, 14, 6); g.fillRect(6, 2, 13, 5);
      g.fillStyle = '#c4a46a'; g.fillRect(-14, 2, 6, 2); g.fillRect(10, 3, 5, 2);
    } else if (enemy.variant === 'ranged' && warn > 0.2) {
      g.fillStyle = '#efb365'; g.fillRect(-10, -58 - lift, 20, 6);
      g.fillStyle = '#8d472e'; g.fillRect(-8, -52 - lift, 16, 4);
    } else if (enemy.variant === 'area' && warn > 0.2) {
      g.fillStyle = '#f0a0c4'; g.fillRect(-18, -32 - lift, 8, 6); g.fillRect(12, -30 - lift, 8, 6);
      g.fillStyle = '#fff6cc'; g.fillRect(-14, -28 - lift, 3, 3); g.fillRect(16, -26 - lift, 3, 3);
    }
    const maxHp = enemy.maxHp || enemy.hp;
    if (maxHp) {
      g.fillStyle = '#1b2421'; g.fillRect(-20, -92, 40, 6);
      g.fillStyle = '#ff826b'; g.fillRect(-19, -91, 38 * Math.max(0, enemy.hp) / maxHp, 4);
    }
    g.restore();
    return;
  }
  if (enemy.kind === 'mimosa') {
    g.fillStyle = '#1b4e32'; g.fillRect(-16, -22, 32, 16);
    g.fillStyle = '#4a8638'; g.fillRect(-14 - warn * 2, -30 + warn * 6, 28, 14);
    g.fillStyle = '#d76b9a'; g.fillRect(-8, -34 + warn * 4, 6, 5); g.fillRect(3, -32 + warn * 4, 6, 5);
    if (warn > 0.25) { g.fillStyle = '#fff6cc'; g.fillRect(-12, -26, 2, 5); g.fillRect(10, -24, 2, 5); }
  } else if (enemy.kind === 'pandan') {
    g.fillStyle = '#6b4a32'; g.fillRect(-8, -8, 16, 10);
    g.fillStyle = '#2d6a34';
    const lift = warn * 8;
    g.fillRect(-18, -34 - lift, 7, 28); g.fillRect(-3, -42 - lift, 7, 36); g.fillRect(12, -32 - lift, 7, 26);
    g.fillStyle = '#97b83e'; g.fillRect(-16, -32 - lift, 2, 18); g.fillRect(14, -28 - lift, 2, 16);
  } else if (enemy.kind === 'pitcher') {
    g.fillStyle = '#245c34'; g.fillRect(-3, -16, 6, 16);
    g.fillStyle = '#8d472e'; g.fillRect(-11 - warn * 2, -38 - warn * 3, 18 + warn * 4, 24);
    g.fillStyle = '#efb365'; g.fillRect(-8, -40 - warn * 3, 12, 4);
  } else {
    g.fillStyle = '#266038';
    const curl = warn * 8;
    g.fillRect(-18 + curl, -28, 12, 22); g.fillRect(6 - curl, -30, 12, 24); g.fillRect(-5, -38 + curl, 10, 18);
    g.fillStyle = '#99bd3b'; g.fillRect(-14 + curl, -24, 3, 12);
  }
  g.restore();
}

export function drawBreakable(g, obj, px, py, age = 0) {
  g.fillStyle = '#11251d88';
  g.beginPath(); g.ellipse(px, py + 2, 14, 4, 0, 0, 7); g.fill();
  if (obj.broken) {
    const spread = Math.min(12, 2 + age);
    if (obj.kind === 'crate') {
      g.fillStyle = '#132e2c'; g.fillRect(px - 12 - spread, py - 2, 8, 4); g.fillRect(px + 4 + spread, py, 9, 3);
      g.fillStyle = '#8a4a2a'; g.fillRect(px - 11 - spread, py - 1, 6, 2); g.fillRect(px + 5 + spread, py + 1, 7, 2);
      g.fillStyle = '#c46a2a'; g.fillRect(px - 2, py + 3, 5, 2);
    } else if (obj.kind === 'debris') {
      g.fillStyle = '#132e2c'; g.fillRect(px - 10 - spread, py, 7, 4); g.fillRect(px + 3 + spread, py + 1, 8, 3);
      g.fillStyle = '#8a8464'; g.fillRect(px - 9 - spread, py + 1, 5, 2); g.fillRect(px + 4 + spread, py + 2, 6, 2);
      g.fillStyle = '#c9b991'; g.fillRect(px - 1, py + 3, 4, 1);
    } else {
      g.fillStyle = '#1b4e32'; g.fillRect(px - 11 - spread, py - 1, 8, 3); g.fillRect(px + 3 + spread, py, 7, 3);
      g.fillStyle = '#4c8339'; g.fillRect(px - 10 - spread, py, 6, 2); g.fillRect(px + 4 + spread, py + 1, 5, 2);
      g.fillStyle = '#99bd3b'; g.fillRect(px - 1, py + 2, 3, 2);
    }
    if (!obj.collected) {
      g.fillStyle = '#132e2c'; g.fillRect(px - 4, py - 6, 8, 6);
      g.fillStyle = obj.drop === 'shell' ? '#f0e2c0' : obj.drop === 'seed' ? '#d7b15a' : obj.drop === 'fibre' ? '#c4b07a' : '#c4a471';
      g.fillRect(px - 3, py - 5, 6, 4);
    }
    return;
  }
  const hurt = obj.hp < obj.maxHp;
  if (obj.kind === 'crate') {
    g.fillStyle = '#132e2c'; g.fillRect(px - 14, py - 16, 28, 18);
    g.fillStyle = hurt ? '#6a3a22' : '#8a4a2a'; g.fillRect(px - 12, py - 14, 24, 14);
    g.fillStyle = '#c46a2a'; g.fillRect(px - 12, py - 14, 24, 2);
    g.fillStyle = '#6a3a22'; g.fillRect(px - 12, py - 8, 24, 2); g.fillRect(px - 1, py - 14, 2, 14);
    g.fillStyle = '#dfc17b'; g.fillRect(px - 10, py - 13, 7, 1);
    if (hurt) { g.fillStyle = '#132e2c'; g.fillRect(px + 4, py - 12, 2, 8); g.fillRect(px - 8, py - 6, 6, 2); }
  } else if (obj.kind === 'debris') {
    g.fillStyle = '#132e2c'; g.fillRect(px - 13, py - 9, 16, 10); g.fillRect(px - 2, py - 13, 14, 9);
    g.fillStyle = '#8a8464'; g.fillRect(px - 12, py - 8, 14, 8); g.fillRect(px - 1, py - 12, 12, 7);
    g.fillStyle = '#c9b991'; g.fillRect(px - 11, py - 8, 8, 1); g.fillRect(px, py - 12, 7, 1);
    g.fillStyle = '#6e6c52'; g.fillRect(px - 6, py - 4, 5, 2);
    if (hurt) { g.fillStyle = '#132e2c'; g.fillRect(px - 4, py - 10, 2, 7); }
  } else {
    g.fillStyle = '#132e2c'; g.fillRect(px - 3, py - 6, 6, 8);
    g.fillStyle = '#1b4e32'; g.fillRect(px - 14, py - 16, 12, 14); g.fillRect(px + 2, py - 18, 13, 16); g.fillRect(px - 6, py - 20, 12, 12);
    g.fillStyle = hurt ? '#2f6a3c' : '#3f7a38'; g.fillRect(px - 12, py - 15, 9, 11); g.fillRect(px + 3, py - 16, 10, 12);
    g.fillStyle = '#4c8a45'; g.fillRect(px - 4, py - 18, 9, 9);
    g.fillStyle = '#99bd3b'; g.fillRect(px - 10, py - 13, 3, 6); g.fillRect(px + 6, py - 14, 3, 5);
    if (hurt) { g.fillStyle = '#8a6a30'; g.fillRect(px - 2, py - 12, 2, 8); }
  }
}

