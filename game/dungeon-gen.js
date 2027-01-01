/* Dungeon Legends — Soul Knight Run Generator v3.2
 * 5×5 grid, 6–9 main rooms connected by REAL corridor rooms (walkable passages).
 * Room shapes: square+4 pillars, cross, L (treasure at the end), octagon boss
 * arena, twin islands with a narrow bridge, trap corridor (spikes/saw/arrows/
 * boulder + floor button). Door lanes are computed from each shape's open edge.
 * Key-locked portal rooms, secret rooms behind cracked walls, per-biome decor.
 * Seeded & deterministic.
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

  /* Room shape archetypes — sizes chosen so every shape fits the static camera */
  const SPECIAL_TYPES = ['shop', 'statue', 'fountain', 'challenge'];

  const SHAPES = {
    square:        { cols: 20, rows: 13 },
    squareSmall:   { cols: 15, rows: 10 },
    squareWide:    { cols: 24, rows: 12 },
    cross:         { cols: 19, rows: 19, arm: 2 },   // half-arm 2 → 5-tile arms
    lshape:        { cols: 19, rows: 15, splitX: 9, splitY: 7 },
    octagon:       { cols: 21, rows: 17, cut: 4 },
    islands:       { cols: 21, rows: 13, bridgeY: [6, 7], gapX: [9, 11] },
    corridorH:     { cols: 9,  rows: 5 },
    corridorV:     { cols: 5,  rows: 9 }
  };

  /* Build floor mask + door tiles + door lane for a shape */
  function buildShape(kind) {
    const def = SHAPES[kind] || SHAPES.square;
    const cols = def.cols, rows = def.rows;
    const cMid = Math.floor(cols / 2);
    const rMid = Math.floor(rows / 2);
    const floor = [];   // [tx, ty]
    const water = [];   // [tx, ty] (islands)

    function inBounds(tx, ty) {
      return tx >= 1 && tx <= cols - 2 && ty >= 1 && ty <= rows - 2;
    }

    for (let ty = 1; ty < rows - 1; ty++) {
      for (let tx = 1; tx < cols - 1; tx++) {
        let ok = true;
        let isWater = false;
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
        }
        if (inBounds(tx, ty)) {
          if (ok) floor.push([tx, ty]);
          else if (isWater) water.push([tx, ty]);
        }
      }
    }

    // door tiles: edge tiles whose inner neighbor is floor; lane = center pixel
    const doorTiles = {};
    const doorLane = {};
    function edgeDoors(dir) {
      let cands = [];
      if (dir === 'N') {
        for (let tx = 1; tx < cols - 1; tx++) {
          if (floor.some(function (f) { return f[0] === tx && f[1] === 1; })) cands.push(tx);
        }
        cands.sort(function (a, b) { return Math.abs(a - cMid) - Math.abs(b - cMid); });
      } else if (dir === 'S') {
        for (let tx = 1; tx < cols - 1; tx++) {
          if (floor.some(function (f) { return f[0] === tx && f[1] === rows - 2; })) cands.push(tx);
        }
        cands.sort(function (a, b) { return Math.abs(a - cMid) - Math.abs(b - cMid); });
      } else if (dir === 'W') {
        for (let ty = 1; ty < rows - 1; ty++) {
          if (floor.some(function (f) { return f[0] === 1 && f[1] === ty; })) cands.push(ty);
        }
        cands.sort(function (a, b) { return Math.abs(a - rMid) - Math.abs(b - rMid); });
      } else {
        for (let ty = 1; ty < rows - 1; ty++) {
          if (floor.some(function (f) { return f[0] === cols - 2 && f[1] === ty; })) cands.push(ty);
        }
        cands.sort(function (a, b) { return Math.abs(a - rMid) - Math.abs(b - rMid); });
      }
      const pick = cands.slice(0, 2).sort(function (a, b) { return a - b; });
      if (pick.length === 0) return { tiles: [], lane: 0 };
      if (dir === 'N' || dir === 'S') {
        return { tiles: pick.map(function (tx) { return [tx, dir === 'N' ? 0 : rows - 1]; }),
                 lane: (pick[0] + pick[pick.length - 1]) / 2 * TILE + TILE / 2 };
      }
      return { tiles: pick.map(function (ty) { return [dir === 'W' ? 0 : cols - 1, ty]; }),
               lane: (pick[0] + pick[pick.length - 1]) / 2 * TILE + TILE / 2 };
    }

    ['N', 'S', 'E', 'W'].forEach(function (dir) {
      const r = edgeDoors(dir);
      doorTiles[dir] = r.tiles;
      doorLane[dir] = r.lane;
    });

    return { cols: cols, rows: rows, floor: floor, water: water, doorTiles: doorTiles, doorLane: doorLane,
             cMid: cMid, rMid: rMid };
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

    function makeRoom(shapeKind, extra) {
      const shape = buildShape(shapeKind);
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
        cols: shape.cols, rows: shape.rows,
        w: shape.cols * TILE, h: shape.rows * TILE,
        floor: shape.floor,
        water: shape.water,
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
      // غرفة الممر بينهما: اتجاه a يشير إلى b
      const horiz = dir.name === 'E' || dir.name === 'W';
      const c = makeRoom(horiz ? 'corridorH' : 'corridorV');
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

    /* ---------- 6. shapes: boss = octagon, combat = variety, L gets a chest ---------- */
    const combatShapes = ['square', 'cross', 'lshape', 'islands', 'square', 'squareWide'];
    mainRooms.forEach(function (r) {
      if (r.type === 'boss') { rebuildRoomShape(r, 'octagon'); return; }
      if (r.type === 'combat') {
        const kind = combatShapes[rng.int(0, combatShapes.length - 1)];
        rebuildRoomShape(r, kind);
        if (kind === 'lshape') {
          // كنز في طرف الحرف L
          r.chests.push({ x: (r.cols - 2) * TILE + TILE / 2, y: (r.rows - 2) * TILE + TILE / 2, tier: 'silver', opened: false, isLoot: true });
        }
      }
    });

    function rebuildRoomShape(room, kind) {
      const shape = buildShape(kind);
      room.shapeKind = kind;
      room.cols = shape.cols; room.rows = shape.rows;
      room.w = shape.cols * TILE; room.h = shape.rows * TILE;
      room.floor = shape.floor;
      room.water = shape.water;
      room.doorTiles = shape.doorTiles;
      room.doorLane = shape.doorLane;
      room.layout = rng.int(0, 3);
      room.obstacles = [];
      room.traps = [];
      room.decor = [];
    }

    /* ---------- 7. trap corridor: one passage becomes the gauntlet ---------- */
    const trapCorr = corridors.length > 0 ? corridors[rng.int(0, corridors.length - 1)] : null;
    if (trapCorr && stageNum >= 2) {
      trapCorr.trapCorridor = true;
      const horiz = trapCorr.shapeKind === 'corridorH';
      const midTy = Math.floor(trapCorr.rows / 2);
      const midTx = Math.floor(trapCorr.cols / 2);
      // spikes across the middle (safe rows above/below)
      const spikeCount = horiz ? 2 : 2;
      for (let i = 0; i < spikeCount; i++) {
        const t = horiz
          ? { tx: 3 + i * 2, ty: midTy }
          : { tx: midTx, ty: 3 + i * 2 };
        if (floorAt(trapCorr, t.tx, t.ty)) trapCorr.traps.push({ tx: t.tx, ty: t.ty, kind: 'spike', phase: rng.int(0, 40) });
      }
      // saw on a rail along the middle line
      if (horiz) {
        trapCorr.traps.push({ kind: 'saw', ty: midTy, x1: TILE * 1.5, x2: trapCorr.w - TILE * 1.5, x: trapCorr.w / 2, vx: 2.0, r: 15 });
      } else {
        trapCorr.traps.push({ kind: 'saw', tx: midTx, y1: TILE * 1.5, y2: trapCorr.h - TILE * 1.5, y: trapCorr.h / 2, vy: 2.0, r: 15, vertical: true });
      }
      // arrow wall fires across the corridor
      if (horiz) {
        trapCorr.traps.push({ kind: 'arrowWall', ty: midTy, side: 'W', phase: 0, cycle: 150 });
      } else {
        trapCorr.traps.push({ kind: 'arrowWall', tx: midTx, side: 'N', phase: 0, cycle: 150, vertical: true });
      }
      // rolling boulder
      if (horiz) {
        trapCorr.boulder = { x: TILE, y: midTy * TILE + TILE / 2, vx: 2.2, r: 14 };
      } else {
        trapCorr.boulder = { x: midTx * TILE + TILE / 2, y: TILE, vy: 2.2, r: 14, vertical: true };
      }
      // زر أرضي عند المدخل يوقف كل الفخاخ
      const entry = faceFloorTile(trapCorr);
      if (entry) trapCorr.trapButton = { tx: entry[0], ty: entry[1], pressed: false };
      trapCorr.trapsDisabled = false;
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

    /* ---------- 8. floor traps in combat/challenge rooms ---------- */
    mainRooms.forEach(function (r) {
      if (r.type !== 'combat' && r.type !== 'challenge' && r.type !== 'portal') return;
      const count = r.type === 'boss' ? 3 : rng.int(2, 4);
      const kinds = trapKinds.slice();
      if (stageNum >= 3) { kinds.push('crack'); kinds.push('arrowWall'); }
      if (stageNum >= 4) { kinds.push('fireStatue'); }
      for (let i = 0; i < count; i++) {
        const kind = kinds[rng.int(0, kinds.length - 1)];
        const spot = safeFloorSpot(r);
        if (!spot) continue;
        if (kind === 'spike' || kind === 'poison' || kind === 'lava') {
          r.traps.push({ tx: spot[0], ty: spot[1], kind: kind, phase: rng.int(0, 119) });
        } else if (kind === 'crack') {
          r.traps.push({ tx: spot[0], ty: spot[1], kind: 'crack', phase: rng.int(0, 80) });
        } else if (kind === 'arrowWall') {
          // on a wall tile facing the room, across from a floor row
          const dir = rng.pick(['N', 'S', 'E', 'W']);
          r.traps.push({ kind: 'arrowWall', tx: spot[0], ty: spot[1], side: dir, phase: rng.int(0, 80), cycle: 150 });
        } else if (kind === 'fireStatue') {
          r.traps.push({ kind: 'fireStatue', tx: spot[0], ty: spot[1], phase: rng.int(0, 100), cycle: 160 });
          // the statue itself blocks
          r.obstacles.push({ tx: spot[0], ty: spot[1], kind: 'pillar', alive: true });
        }
      }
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
          if (dir === 'N') return Math.abs(cx - lane) < TILE * 2.2 && cy < TILE * 3;
          if (dir === 'S') return Math.abs(cx - lane) < TILE * 2.2 && cy > room.h - TILE * 3;
          if (dir === 'W') return Math.abs(cy - lane) < TILE * 2.2 && cx < TILE * 3;
          return Math.abs(cy - lane) < TILE * 2.2 && cx > room.w - TILE * 3;
        });
        const nearCenter = Math.abs(cx - room.w / 2) < TILE && Math.abs(cy - room.h / 2) < TILE;
        return !nearDoor && !nearCenter;
      });
      if (cands.length === 0) return null;
      const pick = cands[rng.int(0, cands.length - 1)];
      return [pick[0], pick[1]];
    }

    /* ---------- 9. obstacles on floor tiles (cover) ---------- */
    mainRooms.forEach(function (r) {
      if (r.type === 'portal' || r.type === 'corridor') return;
      if (r.traps.some(function (t) { return t.kind === 'fireStatue'; })) {
        // statue already placed an obstacle; keep decor light here
      }
      const obs = [];
      function free(tx, ty) {
        if (!floorAt(r, tx, ty)) return false;
        const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
        // protect the full walkable column/row from each door to the center
        const nearDoorLane = Object.keys(r.doorLane).some(function (dir) {
          const lane = r.doorLane[dir];
          if (dir === 'N' || dir === 'S') return Math.abs(cx - lane) < TILE * 1.5;
          return Math.abs(cy - lane) < TILE * 1.5;
        });
        if (nearDoorLane) return false;
        return !obs.some(function (o) { return o.tx === tx && o.ty === ty; }) &&
               !r.traps.some(function (t) { return t.tx === tx && t.ty === ty; });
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
        if (rng.chance(0.6)) {
          add(Math.floor(r.cols / 2) - 1, 3, 'crate');
          add(Math.floor(r.cols / 2) + 1, r.rows - 4, 'crate');
        }
        if (rng.chance(0.5)) add(3, Math.floor(r.rows / 2), 'barrel');
        // deterministic (no rng): keeps the dungeon RNG stream identical for seed stability
        if ((r.cols + r.rows) % 3 === 0) add(r.cols - 4, 4, 'rock');
        if ((r.cols + r.rows) % 3 === 1) add(5, r.rows - 5, 'bush');
      } else if (r.shapeKind === 'cross') {
        // crates at the arm ends for cover
        const cMid = Math.floor(r.cols / 2), rMid = Math.floor(r.rows / 2);
        add(cMid - 1, 3, 'crate'); add(cMid + 1, 3, 'crate');
        add(cMid - 1, r.rows - 4, 'crate'); add(cMid + 1, r.rows - 4, 'crate');
        add(3, rMid - 1, 'barrel'); add(r.cols - 4, rMid + 1, 'barrel');
        if ((cMid + rMid) % 2 === 0) { add(cMid - 4, rMid, 'rock'); add(cMid + 4, rMid, 'bush'); }
      } else if (r.shapeKind === 'lshape') {
        add(4, 4, 'pillar'); add(7, 6, 'crate');
        add(r.cols - 5, r.rows - 4, 'pillar'); add(r.cols - 8, r.rows - 3, 'barrel');
      } else if (r.shapeKind === 'islands') {
        // crates on each island
        add(3, 4, 'crate'); add(6, 9, 'crate'); add(4, 9, 'pillar');
        add(r.cols - 4, 4, 'crate'); add(r.cols - 6, 9, 'crate');
      }
      r.obstacles = obs;
    });

    /* ---------- 10. decor: torches, banners, skulls, roots, water pools ---------- */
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
      // skulls / roots / shells on floor edges (biome-flavoured)
      const biomeId = (opts.biomeId !== undefined) ? opts.biomeId : biomeIdx;
      const edgeKind = { forest: 'root', castle: 'banner', volcano: 'skull', ice: 'crystal', desert: 'skull', underwater: 'shell', space: 'crystal', haunted: 'skull' }[biomeId] || 'root';
      const cands = r.floor.filter(function (f) {
        return f[1] <= 2 || f[1] >= r.rows - 3 || f[0] <= 2 || f[0] >= r.cols - 3;
      });
      const picks = rng.shuffle(cands).slice(0, 4);
      picks.forEach(function (f) { decor.push({ tx: f[0], ty: f[1], kind: edgeKind }); });
      // water pools at edges (not on islands shape — the gap is water already)
      if (r.shapeKind !== 'islands' && rng.chance(0.5)) {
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
          // الوجه يجب أن يكون غير مستخدم (الممرات تشغل وجوهاً أيضاً)
          return !hostRoom.neighbors[dd.name] && !hostRoom.doors[dd.name] &&
                 hostRoom.doorTiles[dd.name] && hostRoom.doorTiles[dd.name].length > 0;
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
    module.exports = { generateDungeon, DIRS, SHAPES, SPECIAL_TYPES };
  } else {
    root.DL = root.DL || {};
    root.DL.generateDungeon = generateDungeon;
    root.DL.DUNGEON_DIRS = DIRS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
