/* Dungeon Legends — Graph-Based Seeded Dungeon Generator (Soul Knight style) */
(function (root) {
  'use strict';

  const isNode = typeof module === 'object' && module.exports;
  const { SeededRNG } = isNode ? require('./core/rng.js') : root.DL;

  const DIRS = [
    { name: 'N', dx: 0, dy: -1, opp: 'S' },
    { name: 'S', dx: 0, dy: 1, opp: 'N' },
    { name: 'E', dx: 1, dy: 0, opp: 'W' },
    { name: 'W', dx: -1, dy: 0, opp: 'E' }
  ];

  function key(x, y) { return x + ',' + y; }

  function generateDungeon(opts) {
    opts = opts || {};
    const rng = new SeededRNG(opts.seed || Date.now());
    const biomeIdx = opts.biomeIdx || 0;
    const targetRooms = opts.roomCount || rng.int(8, 12);

    const grid = new Map();
    const list = [];

    function createRoom(gx, gy) {
      const r = {
        id: list.length,
        gx: gx,
        gy: gy,
        type: 'combat', // start | combat | treasure | shop | event | boss
        doors: { N: false, S: false, E: false, W: false },
        neighbors: {},
        visited: false,
        seen: false,
        cleared: false,
        locked: false,
        depth: 0,
        layout: rng.int(0, 3),
        obstacles: [],
        enemies: [],
        chests: [],
        shopItems: [],
        eventDone: false,
        portalActive: false,
        spawned: false
      };
      grid.set(key(gx, gy), r);
      list.push(r);
      return r;
    }

    const start = createRoom(0, 0);
    start.type = 'start';
    start.visited = true;
    start.seen = true;
    start.cleared = true;

    // Grow connected room graph
    let attempts = 0;
    while (list.length < targetRooms && attempts < 200) {
      attempts++;
      const base = rng.pick(list);
      const dir = rng.pick(DIRS);
      const nx = base.gx + dir.dx;
      const ny = base.gy + dir.dy;
      if (Math.abs(nx) > 4 || Math.abs(ny) > 4) continue;
      const k = key(nx, ny);
      let next = grid.get(k);
      if (!next) {
        next = createRoom(nx, ny);
        next.depth = base.depth + 1;
      } else if (!rng.chance(0.18)) {
        continue;
      }
      base.doors[dir.name] = true;
      base.neighbors[dir.name] = next.id;
      next.doors[dir.opp] = true;
      next.neighbors[dir.opp] = base.id;
    }

    // BFS depth from start for reliable Boss placement
    const q = [start];
    const distMap = new Map([[start.id, 0]]);
    while (q.length > 0) {
      const cur = q.shift();
      const d = distMap.get(cur.id);
      cur.depth = d;
      for (const dir of DIRS) {
        const nid = cur.neighbors[dir.name];
        if (nid !== undefined && !distMap.has(nid)) {
          distMap.set(nid, d + 1);
          q.push(list[nid]);
        }
      }
    }

    // Farthest room = Boss
    let bossRoom = list[list.length - 1];
    for (const r of list) {
      if (r.id !== start.id && r.depth >= bossRoom.depth) bossRoom = r;
    }
    bossRoom.type = 'boss';

    // Special rooms: Treasure (guaranteed 1 + 30% chance), Shop (40%), Event (30%)
    const candidates = rng.shuffle(list.filter(function (r) {
      return r.id !== start.id && r.id !== bossRoom.id;
    }));
    if (candidates.length > 0) {
      const t = candidates.shift();
      t.type = 'treasure';
      t.cleared = true;
    }
    if (candidates.length > 0 && rng.chance(0.65)) {
      const s = candidates.shift();
      s.type = 'shop';
      s.cleared = true;
    }
    if (candidates.length > 0 && rng.chance(0.45)) {
      const e = candidates.shift();
      e.type = 'event';
      e.cleared = true;
    }
    if (candidates.length > 0 && rng.chance(0.30)) {
      const t2 = candidates.shift();
      t2.type = 'treasure';
      t2.cleared = true;
    }

    // Reveal neighbors of start room on minimap
    for (const dir of DIRS) {
      const nid = start.neighbors[dir.name];
      if (nid !== undefined) list[nid].seen = true;
    }

    // Generate interior obstacles (pillars/crates) on 20x13 tile room (avoid doorways & center)
    for (const r of list) {
      if (r.type === 'start' || r.type === 'shop' || r.type === 'treasure' || r.type === 'event') continue;
      const obs = [];
      if (r.layout === 0) {
        obs.push({ tx: 4, ty: 3, kind: 'pillar' }, { tx: 15, ty: 3, kind: 'pillar' });
        obs.push({ tx: 4, ty: 9, kind: 'pillar' }, { tx: 15, ty: 9, kind: 'pillar' });
      } else if (r.layout === 1) {
        obs.push({ tx: 6, ty: 4, kind: 'crate' }, { tx: 13, ty: 4, kind: 'crate' });
        obs.push({ tx: 6, ty: 8, kind: 'crate' }, { tx: 13, ty: 8, kind: 'crate' });
      } else if (r.layout === 2 && r.type !== 'boss') {
        obs.push({ tx: 5, ty: 6, kind: 'pillar' }, { tx: 14, ty: 6, kind: 'pillar' });
        obs.push({ tx: 9, ty: 3, kind: 'crate' }, { tx: 10, ty: 9, kind: 'crate' });
      } else {
        obs.push({ tx: 3, ty: 3, kind: 'pillar' }, { tx: 16, ty: 3, kind: 'pillar' });
        obs.push({ tx: 3, ty: 9, kind: 'pillar' }, { tx: 16, ty: 9, kind: 'pillar' });
      }
      r.obstacles = obs;
    }

    return {
      seed: rng.seed,
      biomeIdx: biomeIdx,
      rooms: list,
      startId: start.id,
      bossId: bossRoom.id,
      currentId: start.id
    };
  }

  if (isNode) {
    module.exports = { generateDungeon, DIRS };
  } else {
    root.DL = root.DL || {};
    root.DL.generateDungeon = generateDungeon;
    root.DL.DUNGEON_DIRS = DIRS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
