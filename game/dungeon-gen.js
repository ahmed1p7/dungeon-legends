/* Dungeon Legends — Soul Knight Run Generator v3.6
 * 5×5 grid, 6–9 main rooms connected by REAL corridor rooms (walkable passages).
 * 12 room templates (square+pillars, cross, L, octagon boss, islands+bridge,
 * trap corridor, T, U, circle, star, zigzag, fortress) with rotation/flip —
 * no two connected rooms share shape+orientation. Door pairs are contiguous
 * runs of edge floor tiles; unlinked faces never get doors.
 * Traps follow placement rules: grouped (line/grid), never in dead-end corners,
 * never next to pillars, never blocking the only path (BFS-validated), and a
 * one-tile safe lane always remains. Seeded & deterministic.
 */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  const { SeededRNG } = isNode ? require('./core/rng.js') : root.DL;

  const TILE = 40;

  const DIRS = [
    { name: 'N', dx: 0, dy: -1, opp: 'S' },
    { name: 'S', dx: 0, dy: 1, opp: 'N' },
    { name: 'E', dx: 1, dy: 0, opp: 'W' },
    { name: 'W', dx: -1, dy: 0, opp: 'E' }
  ];

  function key(x, y) { return x + ',' + y; }

  /* Room shape archetypes — sizes chosen so every shape fits the camera */
  const SPECIAL_TYPES = ['shop', 'statue', 'fountain', 'challenge'];

  /* القوالب الاثنا عشر (+ ممران): مربعة، صليب، L، مثمن، جزر، ممر فخاخ،
     T، U، دائرية، نجمة، زجزاج، حصينة */
  const SHAPES = {
    square:        { cols: 20, rows: 13 },
    squareSmall:   { cols: 15, rows: 10 },
    squareWide:    { cols: 24, rows: 12 },
    cross:         { cols: 19, rows: 19, arm: 2 },   // half-arm 2 → 5-tile arms
    lshape:        { cols: 19, rows: 15, splitX: 9, splitY: 7 },
    octagon:       { cols: 21, rows: 17, cut: 4 },
    islands:       { cols: 21, rows: 13, bridgeY: [6, 7], gapX: [9, 11] },
    /* الممران: عرض بلاطتين وطول 4 بلاطات داخل قشرة بجدار بلاطة واحدة (وفق مواصفة الممرات) */
    corridorH:     { cols: 6,  rows: 5 },
    corridorV:     { cols: 5,  rows: 6 },
    /* --- v3.6: six new templates --- */
    tshape:        { cols: 21, rows: 15, barH: 5 },          // T: شريط أفقي + ساق
    ushape:        { cols: 21, rows: 13, notchX: [8, 12], notchD: 6 }, // U: فتحة في الأعلى
    circle:        { cols: 15, rows: 15 },                    // دائرية بعمود مركزي
    star:          { cols: 19, rows: 19 },                    // نجمة بأربع رؤوس
    zigzag:        { cols: 21, rows: 13 },                    // زجزاج بمنعطفين حادين
    fortress:      { cols: 21, rows: 15 }                     // حصينة: حافة مرتفعة + أعمدة الأركان
  };

  const ALL_TEMPLATES = ['square', 'cross', 'lshape', 'islands', 'tshape', 'ushape',
                         'circle', 'star', 'zigzag', 'fortress'];
  const ORIENTS = [
    { rot: 0, flip: 0 },
    { rot: 90, flip: 0 },
    { rot: 180, flip: 0 },
    { rot: 270, flip: 0 },
    { rot: 0, flip: 1 },   // قلب أفقي
    { rot: 0, flip: 2 }    // قلب عمودي
  ];

  /* بلاطات الأبواب: أزواج متجاورة من بلاطات الحافة الملاصقة للأرضية.
     إن لم يوجد زوج متجاور نختار بلاطة واحدة — لا يُعرض باب أبداً في مكان بلا جدار أرضي أمامه. */
  function computeDoors(cols, rows, floor) {
    const cMid = Math.floor(cols / 2);
    const rMid = Math.floor(rows / 2);
    const floorSet = new Set(floor.map(function (f) { return f[0] + ',' + f[1]; }));
    const doorTiles = {};
    const doorLane = {};

    function faceRun(cands, mid) {
      if (cands.length === 0) return [];
      cands.sort(function (a, b) { return Math.abs(a - mid) - Math.abs(b - mid) || a - b; });
      const best = cands[0];
      const hasL = cands.indexOf(best - 1) >= 0;
      const hasR = cands.indexOf(best + 1) >= 0;
      // زوج بلاطات متجاور بأقصى توسّط لمنتصف الواجهة (فتحة بعرض بلاطتين في منتصف الجدار)
      if (hasL && hasR) {
        const lc = best - 0.5, rc = best + 0.5;
        return Math.abs(lc - mid) <= Math.abs(rc - mid) ? [best - 1, best] : [best, best + 1];
      }
      if (hasR) return [best, best + 1];
      if (hasL) return [best - 1, best];
      return [best];
    }

    function edgeDoors(dir) {
      let cands = [];
      if (dir === 'N') {
        for (let tx = 1; tx < cols - 1; tx++) if (floorSet.has(tx + ',1')) cands.push(tx);
        return faceRun(cands, cMid);
      }
      if (dir === 'S') {
        for (let tx = 1; tx < cols - 1; tx++) if (floorSet.has(tx + ',' + (rows - 2))) cands.push(tx);
        return faceRun(cands, cMid);
      }
      if (dir === 'W') {
        for (let ty = 1; ty < rows - 1; ty++) if (floorSet.has('1,' + ty)) cands.push(ty);
        return faceRun(cands, rMid);
      }
      for (let ty = 1; ty < rows - 1; ty++) if (floorSet.has((cols - 2) + ',' + ty)) cands.push(ty);
      return faceRun(cands, rMid);
    }

    ['N', 'S', 'E', 'W'].forEach(function (dir) {
      const pick = edgeDoors(dir);
      if (pick.length === 0) { doorTiles[dir] = []; doorLane[dir] = 0; return; }
      if (dir === 'N' || dir === 'S') {
        doorTiles[dir] = pick.map(function (tx) { return [tx, dir === 'N' ? 0 : rows - 1]; });
        doorLane[dir] = (pick[0] + pick[pick.length - 1]) / 2 * TILE + TILE / 2;
      } else {
        doorTiles[dir] = pick.map(function (ty) { return [dir === 'W' ? 0 : cols - 1, ty]; });
        doorLane[dir] = (pick[0] + pick[pick.length - 1]) / 2 * TILE + TILE / 2;
      }
    });
    return { doorTiles: doorTiles, doorLane: doorLane };
  }

  /* Build floor mask + water + high ring for a template.
     corridorLen: ممرات بطول مختار (4–8 بلاطات) — القشرة = الطول + جدار بلاطة لكل طرف */
  function buildShape(kind, corridorLen) {
    let def = SHAPES[kind] || SHAPES.square;
    if (kind === 'corridorH' && corridorLen) def = { cols: corridorLen + 2, rows: 5 };
    if (kind === 'corridorV' && corridorLen) def = { cols: 5, rows: corridorLen + 2 };
    const cols = def.cols, rows = def.rows;
    const cMid = Math.floor(cols / 2);
    const rMid = Math.floor(rows / 2);
    const floor = [];   // [tx, ty]
    const water = [];   // [tx, ty] (islands)
    const high = [];    // [tx, ty] حافة مرتفعة (fortress)

    function inBounds(tx, ty) {
      return tx >= 1 && tx <= cols - 2 && ty >= 1 && ty <= rows - 2;
    }

    for (let ty = 1; ty < rows - 1; ty++) {
      for (let tx = 1; tx < cols - 1; tx++) {
        let ok = true;
        let isWater = false;
        let isHigh = false;
        if (kind === 'cross') {
          ok = Math.abs(tx - cMid) <= def.arm || Math.abs(ty - rMid) <= def.arm;
        } else if (kind === 'lshape') {
          ok = tx <= def.splitX || ty >= def.splitY;
        } else if (kind === 'octagon') {
          const dx = Math.abs(tx - cMid), dy = Math.abs(ty - rMid);
          ok = !(dx > cMid - def.cut && dy > rMid - def.cut);
        } else if (kind === 'islands') {
          const inA = tx >= 1 && tx <= def.gapX[0] - 1 && ty >= 1 && ty <= rows - 2;
          const inB = tx >= def.gapX[1] + 1 && tx <= cols - 2 && ty >= 1 && ty <= rows - 2;
          const onBridge = tx >= def.gapX[0] && tx <= def.gapX[1] && ty >= def.bridgeY[0] && ty <= def.bridgeY[1];
          ok = inA || inB || onBridge;
          isWater = !ok;
        } else if (kind === 'corridorH') {
          /* ممر أفقي: الصفّان الأوسطيان (عرض 2) بطول cols-2 — متمركزان داخل القشرة */
          ok = ty >= rMid && ty <= rMid + 1 && tx >= 1 && tx <= cols - 2;
        } else if (kind === 'corridorV') {
          /* ممر عمودي: العمودان الأوسطيان (عرض 2) بطول rows-2 — متمركزان داخل القشرة */
          ok = tx >= cMid && tx <= cMid + 1 && ty >= 1 && ty <= rows - 2;
        } else if (kind === 'tshape') {
          ok = ty <= def.barH || (tx >= cMid - 1 && tx <= cMid + 1);
        } else if (kind === 'ushape') {
          ok = !(tx >= def.notchX[0] && tx <= def.notchX[1] && ty <= def.notchD);
        } else if (kind === 'circle') {
          const a = cMid - 0.4, b = rMid - 0.4;
          ok = ((tx - cMid) * (tx - cMid)) / (a * a) + ((ty - rMid) * (ty - rMid)) / (b * b) <= 1;
        } else if (kind === 'star') {
          const dx = Math.abs(tx - cMid), dy = Math.abs(ty - rMid);
          const armLen = Math.min(cMid - 1, rMid - 1);
          const w = function (d) { return Math.max(1, Math.round(1 + (armLen - d) * 0.5)); };
          ok = (dx <= 2 && dy <= 2) ||
               (ty <= rMid && dx <= w(rMid - ty)) ||
               (ty >= rMid && dx <= w(ty - rMid)) ||
               (tx <= cMid && dy <= w(cMid - tx)) ||
               (tx >= cMid && dy <= w(tx - cMid));
        } else if (kind === 'zigzag') {
          const bandTop = ty >= 1 && ty <= 3;
          const bandBot = ty >= rows - 4 && ty <= rows - 2;
          const rightCol = tx >= cols - 4 && tx <= cols - 2;
          ok = bandTop || bandBot || (rightCol && ty >= 1 && ty <= rows - 2);
        } else if (kind === 'fortress') {
          ok = true;
          isHigh = tx <= 2 || tx >= cols - 3 || ty <= 2 || ty >= rows - 3;
        }
        if (inBounds(tx, ty)) {
          if (ok) floor.push([tx, ty]);
          else if (isWater) water.push([tx, ty]);
          else if (isHigh) { /* wall keeps its look */ }
        }
        if (ok && kind === 'fortress' && inBounds(tx, ty) && isHigh) high.push([tx, ty]);
      }
    }

    const doors = computeDoors(cols, rows, floor);
    return { cols: cols, rows: rows, floor: floor, water: water, high: high,
             doorTiles: doors.doorTiles, doorLane: doors.doorLane,
             cMid: cMid, rMid: rMid };
  }

  /* تدوير (0/90/180/270) أو قلب القالب داخل شبكته — الأبواب تُحسب من بعد التحويل */
  function transformShape(shape, rot, flip) {
    let cols = shape.cols, rows = shape.rows;
    const swap = (rot === 90 || rot === 270);
    function tf(p) {
      let x = p[0], y = p[1];
      if (flip === 1) x = cols - 1 - x;
      if (flip === 2) y = rows - 1 - y;
      if (rot === 90) { const nx = rows - 1 - y, ny = x; x = nx; y = ny; }
      else if (rot === 180) { x = cols - 1 - x; y = rows - 1 - y; }
      else if (rot === 270) { const nx = y, ny = cols - 1 - x; x = nx; y = ny; }
      return [x, y];
    }
    const seenT = {};
    const tFloor = shape.floor.map(tf).filter(function (p) {
      const k = p[0] + ',' + p[1]; if (seenT[k]) return false; seenT[k] = 1; return true;
    });
    const tWater = (shape.water || []).map(tf);
    const tHigh = (shape.high || []).map(tf);
    if (swap) { const t = cols; cols = rows; rows = t; }
    const doors = computeDoors(cols, rows, tFloor);
    return { cols: cols, rows: rows, floor: tFloor, water: tWater, high: tHigh,
             doorTiles: doors.doorTiles, doorLane: doors.doorLane,
             cMid: Math.floor(cols / 2), rMid: Math.floor(rows / 2) };
  }

  function generateDungeon(opts) {
    opts = opts || {};
    const rng = new SeededRNG(opts.seed || Date.now());
    const biomeIdx = opts.biomeIdx || 0;
    const stageNum = opts.stageNum || 1;
    const trapKinds = opts.trapKinds || ['spike', 'poison'];
    const slippery = !!opts.slippery;
    const darkChance = opts.darkChance || 0;
    const gatedPortal = !!opts.gatedPortal;
    const isBossStage = stageNum >= 5;
    const targetRooms = opts.roomCount || rng.int(6, 9);

    const grid = new Map();
    const list = [];

    function makeRoom(shapeKind, extra, corridorLen) {
      const shape = buildShape(shapeKind, corridorLen);
      const r = {
        id: list.length,
        gx: 0, gy: 0,
        type: 'combat',
        doors: { N: false, S: false, E: false, W: false },
        neighbors: {},
        visited: false,
        seen: false,
        cleared: false,
        locked: false,
        depth: 0,
        shapeKind: shapeKind,
        orient: { rot: 0, flip: 0, sig: shapeKind + '|0|0' },
        cols: shape.cols, rows: shape.rows,
        w: shape.cols * TILE, h: shape.rows * TILE,
        floor: shape.floor,
        water: shape.water,
        high: shape.high || [],
        doorTiles: shape.doorTiles,
        doorLane: shape.doorLane,
        layout: rng.int(0, 3),
        obstacles: [],
        traps: [],
        decor: [],
        trapButton: null,
        enemies: [],
        chests: [],
        shopItems: [],
        waves: [],
        waveIdx: 0,
        waveDelay: 0,
        spawnQueue: [],
        obsVersion: 0,
        slippery: slippery,
        dark: false,
        gate: false,
        secret: false,
        needsKey: false,
        keyItem: null,
        lockedT: 0,
        portalActive: false,
        eventDone: false,
        spawned: false,
        boulder: null
      };
      if (extra) Object.assign(r, extra);
      list.push(r);
      return r;
    }

    /* ---------- 1. main rooms on the 5×5 grid ---------- */
    const sx = rng.int(1, 3), sy = rng.int(1, 3);
    const start = makeRoom('square');
    start.gx = sx; start.gy = sy;
    start.type = 'start';
    start.visited = true;
    start.seen = true;
    start.cleared = true;
    grid.set(key(sx, sy), start); // غرفة البداية تشغل خليتها — يمنع توليد غرفة فوقها

    // نمو الغرف + جمع الروابط المباشرة (لقطة) لبناء الممرات عليها
    const links = [];
    const faceUsed = new Set(); // one link per room face — no overwrites
    let attempts = 0;
    while (list.length < targetRooms && attempts < 400) {
      attempts++;
      const base = rng.pick(list);
      const dir = rng.pick(DIRS);
      const nx = base.gx + dir.dx, ny = base.gy + dir.dy;
      if (nx < 0 || nx > 4 || ny < 0 || ny > 4) continue;
      const k = key(nx, ny);
      const existing = grid.get(k);
      const faceA = base.id + ':' + dir.name;
      const faceB = (existing ? existing.id : 'new') + ':' + dir.opp;
      if (faceUsed.has(faceA)) continue;
      if (existing && faceUsed.has(faceB)) continue;
      if (existing) {
        if (!rng.chance(0.16)) continue;
        faceUsed.add(faceA); faceUsed.add(faceB);
        base.doors[dir.name] = true;
        base.neighbors[dir.name] = existing.id;
        existing.doors[dir.opp] = true;
        existing.neighbors[dir.opp] = base.id;
        links.push({ aId: base.id, bId: existing.id, dir: dir.name });
        continue;
      }
      const next = makeRoom('combat');
      next.gx = nx; next.gy = ny;
      next.depth = base.depth + 1;
      grid.set(k, next);
      faceUsed.add(faceA); faceUsed.add(next.id + ':' + dir.opp);
      base.doors[dir.name] = true;
      base.neighbors[dir.name] = next.id;
      next.doors[dir.opp] = true;
      next.neighbors[dir.opp] = base.id;
      links.push({ aId: base.id, bId: next.id, dir: dir.name });
    }

    /* ---------- 2. real corridors between every direct link (snapshot) ---------- */
    const corridors = [];
    links.forEach(function (link) {
      const a = list[link.aId];
      const b = list[link.bId];
      const dir = DIRS.find(function (d) { return d.name === link.dir; });
      // فك الاتصال المباشر
      a.doors[dir.name] = false;
      delete a.neighbors[dir.name];
      b.doors[dir.opp] = false;
      delete b.neighbors[dir.opp];
      // غرفة الممر بينهما: اتجاه a يشير إلى b — طول الممر 4–8 بلاطات (ثابت لكل ممر)
      const horiz = dir.name === 'E' || dir.name === 'W';
      const c = makeRoom(horiz ? 'corridorH' : 'corridorV', null, rng.int(4, 8));
      c.type = 'corridor';
      c.gx = (a.gx + b.gx) / 2;
      c.gy = (a.gy + b.gy) / 2;
      c.cleared = true;
      c.seen = false;
      const faceA = dir.opp;          // طرف الممر المواجه لـ a
      a.doors[dir.name] = true;
      a.neighbors[dir.name] = c.id;
      c.doors[faceA] = true;
      c.neighbors[faceA] = a.id;
      c.doors[dir.name] = true;
      c.neighbors[dir.name] = b.id;
      b.doors[dir.opp] = true;
      b.neighbors[dir.opp] = c.id;
      corridors.push(c);
    });

    /* ---------- 3. BFS depth ---------- */
    const q = [start];
    const distMap = new Map([[start.id, 0]]);
    while (q.length > 0) {
      const cur = q.shift();
      const d = distMap.get(cur.id);
      cur.depth = d;
      for (const dirName in cur.neighbors) {
        const nid = cur.neighbors[dirName];
        if (!distMap.has(nid)) { distMap.set(nid, d + 1); q.push(list[nid]); }
      }
    }

    /* ---------- 4. farthest room = portal (or boss on stage 5) ---------- */
    const mainRooms = list.filter(function (r) { return r.type !== 'corridor'; });
    let endRoom = start;
    mainRooms.forEach(function (r) {
      if (r.id !== start.id && r.depth > endRoom.depth) endRoom = r;
    });
    endRoom.type = isBossStage ? 'boss' : 'portal';

    /* ---------- 5. one special room + chest room ---------- */
    const candidates = rng.shuffle(mainRooms.filter(function (r) {
      return r.id !== start.id && r.id !== endRoom.id;
    }));
    if (candidates.length > 0) {
      const sp = candidates.shift();
      sp.type = SPECIAL_TYPES[rng.int(0, SPECIAL_TYPES.length - 1)];
      if (sp.type !== 'challenge') sp.cleared = true;
    }
    if (candidates.length > 0 && rng.chance(0.85)) {
      const t = candidates.shift();
      t.type = 'treasure';
      t.cleared = true;
    }

    /* ---------- 6. shapes: 12 templates + rotation/flip, لا تكرار متجاور ----------
     * ملاحظة: اختيار الأشكال والفخاخ والزينة يستخدم prng مستقلاً حتى يبقى تدفق
     * البذور الأساسي (نمو الغرف/الممرات/السرية/الموجات) مطابقاً للسلوك السابق. */
    const prng = new SeededRNG(((opts.seed || 1) * 31 + 12345) >>> 0);
    const combatKinds = ALL_TEMPLATES;
    function neighborSigs(room) {
      const sigs = [];
      Object.keys(room.neighbors).forEach(function (d) {
        let nr = list[room.neighbors[d]];
        /* المشي عبر الممر: نسخ المفاتيح أولاً (لأن nr يتغير داخل الحلقة) */
        if (nr && nr.type === 'corridor') {
          const keys = Object.keys(nr.neighbors);
          for (let ki = 0; ki < keys.length; ki++) {
            const other = list[nr.neighbors[keys[ki]]];
            if (other && other.id !== room.id) { nr = other; break; }
          }
        }
        if (nr && nr.orient && nr.type !== 'corridor' && nr.type !== 'secret') sigs.push(nr.orient.sig);
      });
      return sigs;
    }
    mainRooms.forEach(function (r) {
      if (r.type === 'boss') { rebuildRoomShape(r, 'octagon'); return; }
      if (r.type === 'start') return; // غرفة البداية تبقى مربعة ثابتة
      if (r.type !== 'combat' && r.type !== 'treasure' && r.type !== 'challenge' &&
          r.type !== 'portal' && SPECIAL_TYPES.indexOf(r.type) < 0) return;
      const kinds = prng.shuffle(combatKinds.slice());
      let done = false;
      for (let ki = 0; ki < kinds.length && !done; ki++) {
        done = rebuildRoomShape(r, kinds[ki]);
      }
      if (!done) rebuildRoomShape(r, 'square', true);
    });

    /* جولة إصلاح: التجمّع لاحقاً قد يخلق تطابقاً مع جار أُسند مبكراً — نعيد الاختيار */
    for (let pass = 0; pass < 4; pass++) {
      let conflicts = 0;
      mainRooms.forEach(function (r) {
        if (r.type === 'start') return;
        const nbSigs = neighborSigs(r);
        if (nbSigs.indexOf(r.orient.sig) < 0) return;
        conflicts++;
        const kinds = prng.shuffle(combatKinds.slice().filter(function (k) { return k !== r.shapeKind; }));
        let done = false;
        for (let ki = 0; ki < kinds.length && !done; ki++) {
          done = rebuildRoomShape(r, kinds[ki]);
        }
        if (!done) rebuildRoomShape(r, r.shapeKind, true);
      });
      if (conflicts === 0) break;
    }

    /* ---------- 6b. موضع البوابة (Next Stage): مساحة 2×2 خالية تماماً + هامش بلاطة
     * البوابة لا تُوضع أبداً على بلاطة غير قابلة للمشي (جدار/ماء/عائق/فخ):
     * 1) الموضع التقليدي (مركز الغرفة، y=110) يُقبل فقط إذا كانت مساحته + الهامش أرضية خالية
     * 2) وإلا يُنقل إلى أقرب بلاطة أرضية بمساحة 3×3 خالية، مع BFS يضمن الوصول من كل باب */
    const PAD = TILE * 2;          // 2×2 tiles energy pad
    const PAD_MARGIN = TILE / 2;   // half-tile breathing room around the pad
    function padClear(room, x, y) {
      const x0 = Math.floor((x - PAD / 2 - PAD_MARGIN) / TILE);
      const x1 = Math.floor((x + PAD / 2 + PAD_MARGIN - 1) / TILE);
      const y0 = Math.floor((y - PAD / 2 - PAD_MARGIN) / TILE);
      const y1 = Math.floor((y + PAD / 2 + PAD_MARGIN - 1) / TILE);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!floorAt(room, tx, ty)) return false;
        }
      }
      return true;
    }
    function padRect(room, x, y) {
      return {
        x0: Math.floor((x - PAD / 2 - PAD_MARGIN) / TILE),
        x1: Math.floor((x + PAD / 2 + PAD_MARGIN - 1) / TILE),
        y0: Math.floor((y - PAD / 2 - PAD_MARGIN) / TILE),
        y1: Math.floor((y + PAD / 2 + PAD_MARGIN - 1) / TILE)
      };
    }
    function reachableTiles(room, sx, sy) {
      const seen = new Set([sx + ',' + sy]);
      const q = [[sx, sy]];
      while (q.length > 0) {
        const cur = q.shift();
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          const nx = cur[0] + dd[0], ny = cur[1] + dd[1];
          const k = nx + ',' + ny;
          if (seen.has(k) || !floorAt(room, nx, ny)) return;
          seen.add(k);
          q.push([nx, ny]);
        });
      }
      return seen;
    }
    function doorInnerTiles(room) {
      const out = [];
      ['N', 'S', 'E', 'W'].forEach(function (dir) {
        if (!room.doors[dir] || room.neighbors[dir] === undefined) return;
        (room.doorTiles[dir] || []).forEach(function (t) {
          const inner = dir === 'N' ? [t[0], t[1] + 1]
                      : dir === 'S' ? [t[0], t[1] - 1]
                      : dir === 'W' ? [t[0] + 1, t[1]]
                      : [t[0] - 1, t[1]];
          if (floorAt(room, inner[0], inner[1])) out.push(inner[0] + ',' + inner[1]);
        });
      });
      return out;
    }
    function computePortalPos(room) {
      const preferX = room.w / 2;
      const preferY = room.type === 'boss' ? room.h / 2 : 110; // البوابة التقليدية أعلى منتصف الغرفة
      let pos = null;
      if (padClear(room, preferX, preferY)) {
        pos = { x: preferX, y: preferY };
      } else {
        // نقل إلى أقرب بلاطة أرضية بمساحة 3×3 خالية
        const doors = doorInnerTiles(room);
        let best = null, bestScore = Infinity, bestMiss = Infinity;
        room.floor.forEach(function (f) {
          const cx = f[0] * TILE + TILE / 2, cy = f[1] * TILE + TILE / 2;
          if (!padClear(room, cx, cy)) return;
          let miss = 0;
          if (doors.length > 0) {
            const reach = reachableTiles(room, f[0], f[1]);
            doors.forEach(function (k) { if (!reach.has(k)) miss++; });
          }
          const score = Math.hypot(cx - preferX, cy - preferY) + miss * 1000;
          if (miss < bestMiss || (miss === bestMiss && score < bestScore)) {
            bestMiss = miss; bestScore = score; best = { x: cx, y: cy };
          }
        });
        pos = best || { x: preferX, y: preferY };
      }
      room.portalPos = pos;
      room.portalRect = padRect(room, pos.x, pos.y);
    }
    mainRooms.forEach(function (r) {
      if (r.type === 'portal' || r.type === 'boss') computePortalPos(r);
    });
    function inPortalRect(room, tx, ty) {
      const pr = room.portalRect;
      if (!pr) return false;
      return tx >= pr.x0 - 1 && tx <= pr.x1 + 1 && ty >= pr.y0 - 1 && ty <= pr.y1 + 1;
    }

    mainRooms.forEach(function (r) {
      if (r.shapeKind === 'lshape') {
        // كنز في أقصى طرف الحرف L (بعد التدوير/القلب)
        const spot = cornerFloorTile(r, 'max');
        if (spot) r.chests.push({ x: spot[0] * TILE + TILE / 2, y: spot[1] * TILE + TILE / 2, tier: 'silver', opened: false, isLoot: true });
      }
    });

    /* تُعيد true عند نجاح إسناد شكل + اتجاه لا يتعارض مع الجيران */
    function rebuildRoomShape(room, kind, force) {
      const base = buildShape(kind);
      const cands = ORIENTS.map(function (o) {
        return { rot: o.rot, flip: o.flip, s: transformShape(base, o.rot, o.flip),
                 sig: kind + '|' + o.rot + '|' + o.flip };
      });
      prng.shuffle(cands);
      const nbSigs = neighborSigs(room);
      let chosen = force ? cands[0] : null;
      for (let i = 0; i < cands.length; i++) {
        if (nbSigs.indexOf(cands[i].sig) < 0) { chosen = cands[i]; break; }
      }
      if (!chosen) return false; // جرّب شكلاً آخر
      const s = chosen.s;
      room.shapeKind = kind;
      room.orient = { rot: chosen.rot, flip: chosen.flip, sig: chosen.sig };
      room.cols = s.cols; room.rows = s.rows;
      room.w = s.cols * TILE; room.h = s.rows * TILE;
      room.floor = s.floor;
      room.water = s.water;
      room.high = s.high || [];
      room.doorTiles = s.doorTiles;
      room.doorLane = s.doorLane;
      room.layout = prng.int(0, 3);
      room.obstacles = [];
      room.traps = [];
      room.decor = [];
      return true;
    }

    /* أقصى بلاطة أرضية بزاوية (بعد التدوير) — للكنز في طرف الحرف L */
    function cornerFloorTile(room, mode) {
      let best = null, bestV = -Infinity;
      room.floor.forEach(function (f) {
        const v = mode === 'max' ? f[0] + f[1] : -(f[0] + f[1]);
        if (v > bestV) { bestV = v; best = f; }
      });
      return best;
    }

    function floorAt(room, tx, ty) {
      return room.floor.some(function (f) { return f[0] === tx && f[1] === ty; });
    }
    function faceFloorTile(room) {
      // floor tile near the first door lane
      const dt = room.doorTiles.N.length ? room.doorTiles.N[0] : room.doorTiles.S[0] || [Math.floor(room.cols / 2), 1];
      if (dt && floorAt(room, dt[0], 1)) return [dt[0], 1];
      return room.floor[0];
    }

    /* ---------- مسارات الفخاخ: BFS يتحقق أن كل الأبواب تبقى قابلة للوصول ---------- */
    function trapPathOk(room) {
      const floorSet = new Set(room.floor.map(function (f) { return f[0] + ',' + f[1]; }));
      const trapSet = new Set(room.traps
        .filter(function (t) { return t.tx !== undefined; })
        .map(function (t) { return t.tx + ',' + t.ty; }));
      const targets = [];
      ['N', 'S', 'E', 'W'].forEach(function (dir) {
        if (!room.doors[dir] || room.neighbors[dir] === undefined) return;
        (room.doorTiles[dir] || []).forEach(function (t) {
          const inner = dir === 'N' ? [t[0], t[1] + 1]
                      : dir === 'S' ? [t[0], t[1] - 1]
                      : dir === 'W' ? [t[0] + 1, t[1]]
                      : [t[0] - 1, t[1]];
          if (floorSet.has(inner[0] + ',' + inner[1]) && !trapSet.has(inner[0] + ',' + inner[1])) {
            targets.push(inner[0] + ',' + inner[1]);
          }
        });
      });
      if (targets.length === 0) return true;
      // نقطة البداية: أقرب بلاطة أرضية لمركز الغرفة
      let sKey = null, sBest = Infinity;
      room.floor.forEach(function (f) {
        const d = Math.abs(f[0] * TILE + TILE / 2 - room.w / 2) + Math.abs(f[1] * TILE + TILE / 2 - room.h / 2);
        if (d < sBest && !trapSet.has(f[0] + ',' + f[1])) { sBest = d; sKey = f[0] + ',' + f[1]; }
      });
      if (!sKey) return false;
      const seen = new Set([sKey]);
      const bq = [sKey];
      while (bq.length > 0) {
        const cur = bq.shift();
        const parts = cur.split(',');
        const cx = parseInt(parts[0], 10), cy = parseInt(parts[1], 10);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          const nk = (cx + dd[0]) + ',' + (cy + dd[1]);
          if (seen.has(nk)) return;
          if (!floorSet.has(nk) || trapSet.has(nk)) return;
          seen.add(nk);
          bq.push(nk);
        });
      }
      return targets.every(function (t) { return seen.has(t); });
    }

    /* ---------- 7. غرفة الخطرة: عدة الفخاخ الكاملة داخل غرفة قتال ملاصقة لممر —
       الممرات نفسها بلا أي فخاخ (الممر ممر عبور آمن دائماً) ولا تسد الفخاخ مداخل/مخارج الغرفة ---------- */
    const trapCorr = corridors.length > 0 ? corridors[prng.int(0, corridors.length - 1)] : null;
    if (trapCorr && stageNum >= 2) {
      const hostDirs = Object.keys(trapCorr.neighbors).filter(function (d) { return trapCorr.neighbors[d] !== undefined; });
      const host = hostDirs.length > 0 ? list[trapCorr.neighbors[hostDirs[prng.int(0, hostDirs.length - 1)]]] : null;
      if (host && host.type === 'combat') {
        host.dangerRoom = true;
        const horiz = host.w >= host.h;
        const railLane = horiz ? Math.max(2, Math.floor(host.rows / 2) - 2) : Math.max(2, Math.floor(host.cols / 2) - 2);
        if (horiz) {
          host.traps.push({ kind: 'saw', ty: railLane, x1: TILE * 1.5, x2: host.w - TILE * 1.5, x: host.w / 2, vx: 2.0, r: 15 });
          host.boulder = { x: TILE, y: railLane * TILE + TILE / 2, vx: 2.2, r: 14 };
          host.traps.push({ kind: 'arrowWall', ty: railLane, side: 'W', phase: 0, cycle: 150 });
        } else {
          host.traps.push({ kind: 'saw', tx: railLane, y1: TILE * 1.5, y2: host.h - TILE * 1.5, y: host.h / 2, vy: 2.0, r: 15, vertical: true });
          host.boulder = { x: railLane * TILE + TILE / 2, y: TILE, vy: 2.2, r: 14, vertical: true };
          host.traps.push({ kind: 'arrowWall', tx: railLane, side: 'N', phase: 0, cycle: 150, vertical: true });
        }
        // شوك قرب مركز الغرفة عبر قواعد الفخاخ (بعيد عن الأبواب والممرات)
        placeTrapGroup(host, ['spike']);
        // زر أرضي يوقف كل فخاخ الغرفة
        const spot = safeFloorSpot(host);
        if (spot) host.trapButton = { tx: spot[0], ty: spot[1], pressed: false };
        host.trapsDisabled = false;
      }
    }

    /* ---------- 8. floor traps: مجموعات مرتبة بقواعد موقع صارمة ---------- */
    function floorNeighborCount(room, tx, ty) {
      let n = 0;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
        if (floorAt(room, tx + dd[0], ty + dd[1])) n++;
      });
      return n;
    }

    function validTrapTile(room, tx, ty, placed) {
      if (!floorAt(room, tx, ty)) return false;
      const k = tx + ',' + ty;
      if (placed.has(k)) return false;
      if (room.obstacles.some(function (o) { return o.tx === tx && o.ty === ty; })) return false;
      if (room.trapButton && room.trapButton.tx === tx && room.trapButton.ty === ty) return false;
      if (room.keyItem && Math.abs(room.keyItem.x - (tx * TILE + TILE / 2)) < TILE &&
          Math.abs(room.keyItem.y - (ty * TILE + TILE / 2)) < TILE) return false;
      // لا فخ في زاوية مغلقة / نهاية مسار (جار أرضي واحد أو أقل)
      if (floorNeighborCount(room, tx, ty) < 2) return false;
      // لا فخ ملاصق لعمود أو عائق (مسافة ≥ بلاطة)
      if (room.obstacles.some(function (o) {
        return Math.abs(o.tx - tx) <= 1 && Math.abs(o.ty - ty) <= 1;
      })) return false;
      // لا فخ عند مناطق الأبواب (ممر واضح دائماً)
      const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
      const nearDoor = Object.keys(room.doorLane).some(function (dir) {
        const lane = room.doorLane[dir];
        if (lane === 0) return false;
        if (dir === 'N') return Math.abs(cx - lane) < TILE * 2.2 && cy < TILE * 3.2;
        if (dir === 'S') return Math.abs(cx - lane) < TILE * 2.2 && cy > room.h - TILE * 3.2;
        if (dir === 'W') return Math.abs(cy - lane) < TILE * 2.2 && cx < TILE * 3.2;
        return Math.abs(cy - lane) < TILE * 2.2 && cx > room.w - TILE * 3.2;
      });
      if (nearDoor) return false;
      // لا فخ داخل مساحة البوابة (Next Stage) أو ملاصقاً لها
      if (inPortalRect(room, tx, ty)) return false;
      return true;
    }

    function placeTrapGroup(room, kinds) {
      const placed = new Set(room.traps.filter(function (t) { return t.tx !== undefined; })
        .map(function (t) { return t.tx + ',' + t.ty; }));
      const cands = room.floor.filter(function (f) {
        return validTrapTile(room, f[0], f[1], placed);
      }).filter(function (f) {
        // بعيدة عن مركز الظهور (مسافة آمنة للاعب)
        const cx = f[0] * TILE + TILE / 2, cy = f[1] * TILE + TILE / 2;
        return Math.abs(cx - room.w / 2) > TILE * 1.6 || Math.abs(cy - room.h / 2) > TILE * 1.6;
      });
      const shuffled = prng.shuffle(cands.slice());
      const patterns = prng.shuffle(['lineH', 'lineV', 'grid2', 'pairH', 'pairV']);
      for (let ci = 0; ci < shuffled.length; ci++) {
        const ax = shuffled[ci][0], ay = shuffled[ci][1];
        for (let pi = 0; pi < patterns.length; pi++) {
          const pat = patterns[pi];
          let tiles;
          if (pat === 'lineH') tiles = [[ax - 1, ay], [ax, ay], [ax + 1, ay]];
          else if (pat === 'lineV') tiles = [[ax, ay - 1], [ax, ay], [ax, ay + 1]];
          else if (pat === 'grid2') tiles = [[ax, ay], [ax + 1, ay], [ax, ay + 1], [ax + 1, ay + 1]];
          else if (pat === 'pairH') tiles = [[ax, ay], [ax + 1, ay]];
          else tiles = [[ax, ay], [ax, ay + 1]];
          if (!tiles.every(function (t) { return validTrapTile(room, t[0], t[1], placed); })) continue;
          const kind = kinds[prng.int(0, kinds.length - 1)];
          const added = tiles.map(function (t) {
            return { tx: t[0], ty: t[1], kind: kind, phase: prng.int(0, 119) };
          });
          room.traps.push.apply(room.traps, added);
          if (trapPathOk(room)) return true; // المسار الآمن باقٍ
          room.traps.length -= added.length; // تراجع وجرّب موضعاً آخر
        }
      }
      return false;
    }

    mainRooms.forEach(function (r) {
      if (r.type !== 'combat' && r.type !== 'challenge' && r.type !== 'portal') return;
      const kinds = trapKinds.slice();
      if (stageNum >= 2) { kinds.push('fireJet'); kinds.push('plate'); }
      if (stageNum >= 3) { kinds.push('crack'); kinds.push('arrowWall'); kinds.push('laser'); }
      if (stageNum >= 4) { kinds.push('fireStatue'); kinds.push('fallCeil'); }
      const groupCount = r.type === 'boss' ? 2 : prng.int(1, 2);
      for (let g = 0; g < groupCount; g++) placeTrapGroup(r, kinds);
      // زر أرضي يوقف الفخاخ عندما تتعدى الفخاخ 3
      if (r.traps.length >= 3) {
        const spot = safeFloorSpot(r);
        if (spot) r.trapButton = { tx: spot[0], ty: spot[1], pressed: false };
        r.trapsDisabled = false;
      }
    });

    function safeFloorSpot(room) {
      // floor tile away from door lanes and room center
      const cands = room.floor.filter(function (f) {
        const cx = f[0] * TILE + TILE / 2, cy = f[1] * TILE + TILE / 2;
        const nearDoor = Object.keys(room.doorLane).some(function (dir) {
          const lane = room.doorLane[dir];
          if (lane === 0) return false;
          if (dir === 'N') return Math.abs(cx - lane) < TILE * 2.2 && cy < TILE * 3;
          if (dir === 'S') return Math.abs(cx - lane) < TILE * 2.2 && cy > room.h - TILE * 3;
          if (dir === 'W') return Math.abs(cy - lane) < TILE * 2.2 && cx < TILE * 3;
          return Math.abs(cy - lane) < TILE * 2.2 && cx > room.w - TILE * 3;
        });
        const nearCenter = Math.abs(cx - room.w / 2) < TILE && Math.abs(cy - room.h / 2) < TILE;
        return !nearDoor && !nearCenter && !inPortalRect(room, f[0], f[1]);
      });
      if (cands.length === 0) return null;
      const pick = cands[prng.int(0, cands.length - 1)];
      return [pick[0], pick[1]];
    }

    /* ---------- 9. obstacles on floor tiles (cover) ---------- */
    mainRooms.forEach(function (r) {
      if (r.type === 'portal' || r.type === 'corridor') return;
      const obs = r.obstacles.slice(); // أعمدة fireStatue المضافة سابقاً
      function free(tx, ty) {
        if (!floorAt(r, tx, ty)) return false;
        const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
        // protect the full walkable column/row from each door to the center
        const nearDoorLane = Object.keys(r.doorLane).some(function (dir) {
          const lane = r.doorLane[dir];
          if (lane === 0) return false;
          if (dir === 'N' || dir === 'S') return Math.abs(cx - lane) < TILE * 1.5;
          return Math.abs(cy - lane) < TILE * 1.5;
        });
        if (nearDoorLane) return false;
        if (obs.some(function (o) { return o.tx === tx && o.ty === ty; })) return false;
        // لا عائق داخل مساحة البوابة أو ملاصقاً لها
        if (inPortalRect(r, tx, ty)) return false;
        // لا عائق على بلاطة فخ ولا ملاصق لها (عمود التمثال fireStatue استثناء مقصود)
        if (r.traps.some(function (t) {
          if (t.tx === undefined || t.kind === 'fireStatue') return false;
          return Math.abs(t.tx - tx) <= 1 && Math.abs(t.ty - ty) <= 1;
        })) return false;
        return true;
      }
      function add(tx, ty, kind) { if (free(tx, ty)) obs.push({ tx: tx, ty: ty, kind: kind, alive: true }); }

      if (r.type === 'boss') {
        // octagon: two pillar pairs for cover
        add(r.shapeKind === 'octagon' ? Math.floor(r.cols / 2) - 4 : 5, Math.floor(r.rows / 2) - 2, 'pillar');
        add(Math.floor(r.cols / 2) + 3, Math.floor(r.rows / 2) - 2, 'pillar');
        add(Math.floor(r.cols / 2) - 4, Math.floor(r.rows / 2) + 1, 'pillar');
        add(Math.floor(r.cols / 2) + 3, Math.floor(r.rows / 2) + 1, 'pillar');
      } else if (r.shapeKind === 'square' || r.shapeKind === 'squareWide' || r.shapeKind === 'squareSmall') {
        // four pillars for cover
        add(4, 3, 'pillar'); add(r.cols - 5, 3, 'pillar');
        add(4, r.rows - 4, 'pillar'); add(r.cols - 5, r.rows - 4, 'pillar');
        if (prng.chance(0.6)) {
          add(Math.floor(r.cols / 2) - 1, 3, 'crate');
          add(Math.floor(r.cols / 2) + 1, r.rows - 4, 'crate');
        }
        if (prng.chance(0.5)) add(3, Math.floor(r.rows / 2), 'barrel');
        if ((r.cols + r.rows) % 3 === 0) add(r.cols - 4, 4, 'rock');
        if ((r.cols + r.rows) % 3 === 1) add(5, r.rows - 5, 'bush');
      } else if (r.shapeKind === 'cross') {
        const cMid = Math.floor(r.cols / 2), rMid = Math.floor(r.rows / 2);
        add(cMid - 1, 3, 'crate'); add(cMid + 1, 3, 'crate');
        add(cMid - 1, r.rows - 4, 'crate'); add(cMid + 1, r.rows - 4, 'crate');
        add(3, rMid - 1, 'barrel'); add(r.cols - 4, rMid + 1, 'barrel');
        if ((cMid + rMid) % 2 === 0) { add(cMid - 4, rMid, 'rock'); add(cMid + 4, rMid, 'bush'); }
      } else if (r.shapeKind === 'lshape') {
        add(4, 4, 'pillar'); add(7, 6, 'crate');
        add(r.cols - 5, r.rows - 4, 'pillar'); add(r.cols - 8, r.rows - 3, 'barrel');
      } else if (r.shapeKind === 'islands') {
        add(3, 4, 'crate'); add(6, 9, 'crate'); add(4, 9, 'pillar');
        add(r.cols - 4, 4, 'crate'); add(r.cols - 6, 9, 'crate');
      } else if (r.shapeKind === 'circle') {
        // عمود مركزي للحماية
        add(Math.floor(r.cols / 2), Math.floor(r.rows / 2), 'pillar');
        add(3, 3, 'barrel'); add(r.cols - 4, r.rows - 4, 'barrel');
      } else if (r.shapeKind === 'star') {
        // صناديق عند رؤوس النجمة الأربعة
        const cMid = Math.floor(r.cols / 2), rMid = Math.floor(r.rows / 2);
        add(cMid, 2, 'crate'); add(cMid, r.rows - 3, 'crate');
        add(2, rMid, 'crate'); add(r.cols - 3, rMid, 'crate');
      } else if (r.shapeKind === 'tshape') {
        // براميل عند التقاطع
        const cMid = Math.floor(r.cols / 2);
        add(cMid - 2, 6, 'barrel'); add(cMid + 2, 6, 'barrel');
        add(3, 2, 'crate'); add(r.cols - 4, 2, 'crate');
      } else if (r.shapeKind === 'ushape') {
        // صناديق في طرفي الذراعين
        add(3, 3, 'crate'); add(r.cols - 4, 3, 'crate');
        add(Math.floor(r.cols / 2), r.rows - 3, 'barrel');
      } else if (r.shapeKind === 'zigzag') {
        // عوائق عند المنعطفين الحادين
        add(r.cols - 4, 2, 'barrel'); add(3, r.rows - 3, 'barrel');
        add(10, 6, 'crate');
      } else if (r.shapeKind === 'fortress') {
        // عمودان في كل ركن
        add(3, 3, 'pillar'); add(5, 3, 'pillar');
        add(r.cols - 4, 3, 'pillar'); add(r.cols - 6, 3, 'pillar');
        add(3, r.rows - 4, 'pillar'); add(5, r.rows - 4, 'pillar');
        add(r.cols - 4, r.rows - 4, 'pillar'); add(r.cols - 6, r.rows - 4, 'pillar');
        add(Math.floor(r.cols / 2), Math.floor(r.rows / 2), 'crate');
      }
      // أعمدة الليزر: زوج على محور واحد في غرف القتال
      if (r.traps.some(function (t) { return t.kind === 'laser'; })) return; // ستضاف مع الفخ
      r.obstacles = obs;
    });

    /* أعمدة الليزر: تُثبت زوجاً من الأعمدة على محور أرضي حر ثم يُوضع الفخ بينهما */
    mainRooms.forEach(function (r) {
      if (r.type !== 'combat' && r.type !== 'challenge') return;
      const horiz = r.w >= r.h;
      const cands = r.floor.filter(function (f) {
        // بلاطات على صف/عمود واحد بعيدة عن الأبواب والعوائق
        const cx = f[0] * TILE + TILE / 2, cy = f[1] * TILE + TILE / 2;
        const nearDoorLane = Object.keys(r.doorLane).some(function (dir) {
          const lane = r.doorLane[dir];
          if (lane === 0) return false;
          if (dir === 'N' || dir === 'S') return Math.abs(cx - lane) < TILE * 1.5;
          return Math.abs(cy - lane) < TILE * 1.5;
        });
        if (nearDoorLane) return false;
        if (inPortalRect(r, f[0], f[1])) return false; // أعمدة الليزر بعيدة عن البوابة
        if (r.obstacles.some(function (o) { return o.tx === f[0] && o.ty === f[1]; })) return false;
        if (r.traps.some(function (t) { return t.tx === f[0] && t.ty === f[1]; })) return false;
        // مراسي الليزر تخضع لنفس قواعد الجوار: لا ملاصقة لفخ آخر أو زر أو مفتاح
        if (r.traps.some(function (t) {
          if (t.tx === undefined || t.kind === 'laser') return false;
          return Math.abs(t.tx - f[0]) <= 1 && Math.abs(t.ty - f[1]) <= 1;
        })) return false;
        if (r.trapButton && Math.abs(r.trapButton.tx - f[0]) <= 1 && Math.abs(r.trapButton.ty - f[1]) <= 1) return false;
        if (r.keyItem && Math.abs(r.keyItem.x - (f[0] * TILE + TILE / 2)) < TILE * 1.5 &&
            Math.abs(r.keyItem.y - (f[1] * TILE + TILE / 2)) < TILE * 1.5) return false;
        return true;
      });
      let placed = false;
      for (let i = 0; i < cands.length && !placed; i++) {
        for (let j = i + 1; j < cands.length && !placed; j++) {
          const a = cands[i], b = cands[j];
          const aligned = horiz ? (a[1] === b[1] && Math.abs(a[0] - b[0]) >= 4)
                                : (a[0] === b[0] && Math.abs(a[1] - b[1]) >= 4);
          if (!aligned) continue;
          r.obstacles.push({ tx: a[0], ty: a[1], kind: 'pillar', alive: true });
          r.obstacles.push({ tx: b[0], ty: b[1], kind: 'pillar', alive: true });
          if (horiz) {
            r.traps.push({ kind: 'laser', tx: a[0], ty: a[1], tx2: b[0], ty2: b[1],
                           horizontal: true, x1: a[0] * TILE + TILE, x2: b[0] * TILE,
                           y: a[1] * TILE + TILE / 2, phase: prng.int(0, 120), cycle: 220 });
          } else {
            r.traps.push({ kind: 'laser', tx: a[0], ty: a[1], tx2: b[0], ty2: b[1],
                           horizontal: false, y1: a[1] * TILE + TILE, y2: b[1] * TILE,
                           x: a[0] * TILE + TILE / 2, phase: prng.int(0, 120), cycle: 220 });
          }
          placed = true;
        }
      }
    });

    /* ---------- 10. decor: مزيج مختلف لكل غرفة حسب العالم ---------- */
    const biomeId = (opts.biomeId !== undefined) ? opts.biomeId : biomeIdx;
    const flavorPool = {
      forest: ['root', 'stain', 'crack'], castle: ['banner', 'stain', 'crack'],
      volcano: ['skull', 'ash', 'crack'], ice: ['crystal', 'crack', 'stain'],
      desert: ['skull', 'crack', 'stain'], underwater: ['shell', 'stain', 'crack'],
      space: ['crystal', 'ash', 'crack'], haunted: ['skull', 'ash', 'stain']
    };
    const pool = flavorPool[biomeId] || ['root', 'crack', 'stain'];
    mainRooms.forEach(function (r) {
      const decor = [];
      // torches along the north face every ~5 tiles
      for (let tx = 3; tx < r.cols - 3; tx += 5) {
        decor.push({ tx: tx, ty: 0, kind: 'torch' });
      }
      // banners near door lanes
      Object.keys(r.doorLane).forEach(function (dir) {
        if (dir === 'N' && r.doorTiles.N.length) {
          decor.push({ tx: r.doorTiles.N[0][0] - 2, ty: 0, kind: 'banner' });
        }
      });
      // مزيج مختلف لكل غرفة: نوعان من نكهة العالم + عشوائية
      const f1 = pool[(r.id * 7 + 1) % pool.length];
      const f2 = pool[(r.id * 5 + 2) % pool.length];
      const cands = r.floor.filter(function (f) {
        return f[1] <= 2 || f[1] >= r.rows - 3 || f[0] <= 2 || f[0] >= r.cols - 3;
      });
      const picks = prng.shuffle(cands.slice()).slice(0, 4 + (r.id % 3));
      picks.forEach(function (f, i) {
        decor.push({ tx: f[0], ty: f[1], kind: (i % 2 === 0) ? f1 : f2 });
      });
      // water pools at edges (not on islands shape — the gap is water already)
      if (r.shapeKind !== 'islands' && prng.chance(0.5)) {
        const spot = safeFloorSpot(r);
        if (spot) decor.push({ tx: spot[0], ty: spot[1], kind: 'water' });
      }
      r.decor = decor;
    });

    /* ---------- 11. key-locked portal/boss + key in a reachable room ---------- */
    if (stageNum >= 2 && rng.chance(0.22)) {
      endRoom.needsKey = true;
      const keyRooms = mainRooms.filter(function (r) {
        return r.id !== start.id && r.id !== endRoom.id &&
               (r.type === 'combat' || r.type === 'treasure' || r.type === 'challenge') && r.depth >= 1;
      });
      if (keyRooms.length > 0) {
        const kr = keyRooms[rng.int(0, keyRooms.length - 1)];
        const spot = safeFloorSpot(kr) || kr.floor[0];
        kr.keyItem = { x: spot[0] * TILE + TILE / 2, y: spot[1] * TILE + TILE / 2, taken: false };
      } else {
        endRoom.needsKey = false;
      }
    }

    /* ---------- 11b. secret room behind a cracked wall (direct attach) ---------- */
    if (rng.chance(0.2)) {
      const hosts = mainRooms.filter(function (r) {
        return r.type === 'combat' || r.type === 'challenge';
      });
      const hostRoom = hosts.length > 0 ? hosts[rng.int(0, hosts.length - 1)] : null;
      if (hostRoom) {
        const freeDirs = DIRS.filter(function (dd) {
          if (!hostRoom.doorTiles[dd.name] || hostRoom.doorTiles[dd.name].length === 0) return false;
          if (hostRoom.neighbors[dd.name] || hostRoom.doors[dd.name]) return false;
          /* خلية الشبكة المستهدفة يجب أن تكون حرة — لا غرفتين فوق بعضهما على الخريطة المصغرة */
          if (grid.has(key(hostRoom.gx + dd.dx, hostRoom.gy + dd.dy))) return false;
          // الباب السري يجب أن يبقي مساراً خالياً من الفخاخ في الغرفة المضيفة (نحاكي الإرفاق ثم نتراجع)
          hostRoom.doors[dd.name] = true;
          hostRoom.neighbors[dd.name] = -1;
          const okPath = trapPathOk(hostRoom);
          hostRoom.doors[dd.name] = false;
          delete hostRoom.neighbors[dd.name];
          return okPath;
        });
        if (freeDirs.length > 0) {
          const dd = freeDirs[rng.int(0, freeDirs.length - 1)];
          const secret = makeRoom('squareSmall');
          secret.type = 'secret';
          secret.gx = hostRoom.gx + dd.dx;
          secret.gy = hostRoom.gy + dd.dy;
          secret.cleared = true;
          secret.seen = false;
          secret.hiddenEntry = true;
          secret.chests.push({ x: secret.w / 2, y: secret.h / 2, tier: 'gold', opened: false });
          hostRoom.doors[dd.name] = true;
          hostRoom.neighbors[dd.name] = secret.id;
          secret.doors[dd.opp] = true;
          secret.neighbors[dd.opp] = hostRoom.id;
          grid.set(key(secret.gx, secret.gy), secret);
        }
      }
    }

    /* ---------- 11c. wave configuration for combat & challenge rooms ---------- */
    mainRooms.forEach(function (r) {
      if (r.type !== 'combat' && r.type !== 'challenge') return;
      let waveCount;
      if (r.type === 'challenge') waveCount = 2;
      else if (stageNum >= 4) waveCount = rng.int(2, 3);
      else waveCount = rng.int(1, 3);
      const waves = [];
      for (let w = 0; w < waveCount; w++) {
        const baseCount = r.type === 'challenge' ? 5 : (stageNum >= 3 ? 4 : 3);
        const n = Math.min(9, baseCount + Math.floor(stageNum / 2) + biomeIdx + (w > 0 ? 1 : 0));
        const eliteChance = r.type === 'challenge'
          ? 0.5
          : (stageNum >= 2 ? 0.10 + stageNum * 0.05 + biomeIdx * 0.05 : 0);
        const entries = [];
        for (let i = 0; i < n; i++) {
          entries.push({ elite: rng.chance(eliteChance) });
        }
        if (stageNum >= 3 && w === Math.min(1, waveCount - 1) && rng.chance(0.55)) {
          entries[Math.floor(rng.range(0, entries.length))].mini = true;
        }
        waves.push(entries);
      }
      r.waves = waves;
    });

    /* ---------- 12. dark rooms (haunted) + gates ---------- */
    mainRooms.forEach(function (r) {
      if (r.type !== 'start' && darkChance > 0 && rng.chance(darkChance)) r.dark = true;
    });
    const portalRoom = mainRooms.find(function (r) { return r.type === 'portal'; });
    if (portalRoom && gatedPortal) portalRoom.gate = true;

    /* ---------- 13. reveal start neighbors ---------- */
    for (const dirName in start.neighbors) {
      const nid = start.neighbors[dirName];
      if (!list[nid]) continue;
      list[nid].seen = true;
      // also reveal rooms at the other end of corridors from start
      if (list[nid].type === 'corridor') {
        for (const dirName2 in list[nid].neighbors) {
          const nid2 = list[nid].neighbors[dirName2];
          if (list[nid2] && list[nid2].type !== 'secret') list[nid2].seen = true;
        }
      }
    }

    /* ---------- 14. إزالة الأبواب الوهمية: بلاطات الباب تُحفظ فقط للوجوه المرتبطة فعلاً.
       doorTiles تُحسب لكل الواجهات داخل القالب قبل معرفة الروابط — أي إطار باب على وجه
       بلا جار يظهر مدفوناً داخل الجدار. نفرّغها هنا بعد اكتمال كل الروابط والممرات والغرف السرية. */
    list.forEach(function (r) {
      ['N', 'S', 'E', 'W'].forEach(function (dir) {
        if (!r.doors[dir] || r.neighbors[dir] === undefined) {
          r.doorTiles[dir] = [];
          r.doorLane[dir] = 0;
        }
      });
    });

    return {
      seed: rng.seed,
      biomeIdx: biomeIdx,
      stageNum: stageNum,
      isBossStage: isBossStage,
      trapKinds: trapKinds,
      rooms: list,
      startId: start.id,
      endId: endRoom.id,
      bossId: endRoom.id,
      portalId: endRoom.id,
      currentId: start.id,
      roomCount: mainRooms.length
    };
  }

  if (isNode) {
    module.exports = { generateDungeon, DIRS, SHAPES, SPECIAL_TYPES, ALL_TEMPLATES, ORIENTS, buildShape, transformShape };
  } else {
    root.DL = root.DL || {};
    root.DL.generateDungeon = generateDungeon;
    root.DL.DUNGEON_DIRS = DIRS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
