/* Dungeon Legends — Soul Knight Run Generator
 * 5×5 grid, 6–9 connected rooms (all reachable by construction),
 * room types: start / combat / treasure / special (shop|statue|fountain|challenge) / portal (or boss on stage 5),
 * variable room sizes & shapes, obstacles (pillars/crates/barrels), traps (spikes/poison/lava),
 * combat wave configuration. Seeded & deterministic.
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

  /* Room size archetypes (in tiles) — small / medium / large with shape variants */
  const ROOM_SHAPES = [
    { size: 'small',  shape: 'square', cols: 14, rows: 10 },
    { size: 'small',  shape: 'wide',   cols: 17, rows: 9  },
    { size: 'small',  shape: 'tall',   cols: 11, rows: 12 },
    { size: 'medium', shape: 'square', cols: 20, rows: 13 },
    { size: 'medium', shape: 'wide',   cols: 24, rows: 11 },
    { size: 'medium', shape: 'tall',   cols: 16, rows: 16 },
    { size: 'large',  shape: 'square', cols: 26, rows: 16 },
    { size: 'large',  shape: 'wide',   cols: 30, rows: 14 },
    { size: 'large',  shape: 'tall',   cols: 18, rows: 19 }
  ];

  const SPECIAL_TYPES = ['shop', 'statue', 'fountain', 'challenge'];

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

    function createRoom(gx, gy) {
      const r = {
        id: list.length,
        gx: gx, gy: gy,
        type: 'combat', // start | combat | treasure | shop | statue | fountain | challenge | portal | boss
        doors: { N: false, S: false, E: false, W: false },
        neighbors: {},
        visited: false,
        seen: false,
        cleared: false,
        locked: false,
        depth: 0,
        size: 'medium',
        shape: 'square',
        cols: 20, rows: 13,
        w: 20 * TILE, h: 13 * TILE,
        layout: rng.int(0, 3),
        obstacles: [],
        traps: [],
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
        portalActive: false,
        eventDone: false,
        spawned: false
      };
      grid.set(key(gx, gy), r);
      list.push(r);
      return r;
    }

    /* --- 1. Grow a fully-connected room graph on the 5×5 grid --- */
    const sx = rng.int(1, 3), sy = rng.int(1, 3);
    const start = createRoom(sx, sy);
    start.type = 'start';
    start.visited = true;
    start.seen = true;
    start.cleared = true;

    let attempts = 0;
    while (list.length < targetRooms && attempts < 300) {
      attempts++;
      // Pick a random existing room and try to expand to a free neighbor cell
      const base = rng.pick(list);
      const dir = rng.pick(DIRS);
      const nx = base.gx + dir.dx;
      const ny = base.gy + dir.dy;
      if (nx < 0 || nx > 4 || ny < 0 || ny > 4) continue;
      const k = key(nx, ny);
      let next = grid.get(k);
      if (!next) {
        next = createRoom(nx, ny);
        next.depth = base.depth + 1;
      } else if (!rng.chance(0.16)) {
        continue; // sometimes link two existing rooms (loops)
      }
      base.doors[dir.name] = true;
      base.neighbors[dir.name] = next.id;
      next.doors[dir.opp] = true;
      next.neighbors[dir.opp] = base.id;
    }

    /* --- 2. BFS depth from start — every room is reachable by construction --- */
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

    /* --- 3. Farthest room = portal (or boss on the 5th stage) --- */
    let endRoom = start;
    for (const r of list) {
      if (r.id !== start.id && r.depth > endRoom.depth) endRoom = r;
    }
    endRoom.type = isBossStage ? 'boss' : 'portal';

    /* --- 4. Exactly one special room (shop / statue / fountain / challenge) + a chest room --- */
    const candidates = rng.shuffle(list.filter(function (r) {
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

    /* --- 5. Room sizes & shapes --- */
    for (const r of list) {
      if (r.type !== 'start' && darkChance > 0 && rng.chance(darkChance)) r.dark = true;
      let pick;
      if (r.type === 'start' || r.type === 'portal') pick = ROOM_SHAPES[3]; // medium square
      else if (r.type === 'boss') pick = ROOM_SHAPES[6]; // large square
      else if (r.type === 'challenge') pick = rng.pick([ROOM_SHAPES[3], ROOM_SHAPES[6]]);
      else if (r.type === 'treasure' || r.type === 'shop' || r.type === 'statue' || r.type === 'fountain') {
        pick = rng.pick([ROOM_SHAPES[0], ROOM_SHAPES[3], ROOM_SHAPES[4]]);
      } else {
        pick = rng.pick(ROOM_SHAPES);
      }
      r.size = pick.size;
      r.shape = pick.shape;
      r.cols = pick.cols;
      r.rows = pick.rows;
      r.w = pick.cols * TILE;
      r.h = pick.rows * TILE;
    }

    /* --- 6. Interior props: pillars / crates / barrels (keep doors & spawn center clear) --- */
    for (const r of list) {
      if (r.type === 'portal' || r.type === 'fountain' || r.type === 'statue' || r.type === 'shop') continue;
      const obs = [];
      const cMid = Math.floor(r.cols / 2);
      const rMid = Math.floor(r.rows / 2);
      function free(tx, ty) {
        if (tx <= 1 || ty <= 1 || tx >= r.cols - 2 || ty >= r.rows - 2) return false;
        if (Math.abs(tx - cMid) <= 1 && Math.abs(ty - rMid) <= 1) return false; // center clear
        // keep the full door lanes clear (N/S lane = cols cMid-1..cMid, W/E lane = rows rMid-1..rMid)
        // so the player can always walk straight from the center through any door
        if (tx === cMid - 1 || tx === cMid) return false;
        if (ty === rMid - 1 || ty === rMid) return false;
        return !obs.some(function (o) { return o.tx === tx && o.ty === ty; });
      }
      function add(tx, ty, kind) { if (free(tx, ty)) obs.push({ tx: tx, ty: ty, kind: kind, alive: true }); }

      const density = r.type === 'boss' ? 0.6 : 1;
      if (r.layout === 0) {
        // Symmetric pillars ring
        add(4, 3, 'pillar'); add(r.cols - 5, 3, 'pillar');
        add(4, r.rows - 4, 'pillar'); add(r.cols - 5, r.rows - 4, 'pillar');
        if (r.cols > 20) { add(6, 3, 'pillar'); add(r.cols - 7, 3, 'pillar'); }
      } else if (r.layout === 1) {
        // Crate cluster + barrels
        add(cMid - 3, 3, 'crate'); add(cMid + 2, 3, 'crate'); add(cMid, 4, 'crate');
        add(3, rMid + 2, 'barrel'); add(r.cols - 4, rMid - 2, 'barrel');
      } else if (r.layout === 2 && r.type !== 'boss') {
        // Mixed cover
        add(4, rMid - 1, 'pillar'); add(r.cols - 5, rMid + 1, 'pillar');
        add(cMid - 2, r.rows - 4, 'crate'); add(cMid + 3, 3, 'barrel');
        add(cMid + 5, rMid, 'crate');
      } else {
        // Cover clusters: two symmetric groups of 2-3 props per quadrant pair
        const n = Math.round((3 + rng.int(0, 3)) * density);
        for (let i = 0; i < n; i++) {
          const tx = rng.int(3, r.cols - 4);
          const ty = rng.int(3, r.rows - 4);
          add(tx, ty, rng.pick(['pillar', 'crate', 'crate', 'barrel']));
        }
        // symmetric cover pair near the center line
        const kindA = rng.pick(['crate', 'barrel', 'pillar']);
        add(cMid - 4, rMid - 3, kindA);
        add(cMid + 4, rMid + 3, kindA);
        if (rng.chance(0.5)) {
          const kindB = rng.pick(['crate', 'pillar']);
          add(cMid - 6, rMid + 2, kindB);
          add(cMid + 6, rMid - 2, kindB);
        }
      }
      r.obstacles = obs;
    }

    /* --- 7. Floor traps (spikes / poison / lava by biome) --- */
    for (const r of list) {
      if (r.type === 'shop' || r.type === 'statue' || r.type === 'fountain' || r.type === 'treasure' || r.type === 'start') continue;
      const count = r.type === 'boss' ? 4 : rng.int(2, 5);
      const traps = [];
      for (let i = 0; i < count; i++) {
        const tx = rng.int(3, r.cols - 4);
        const ty = rng.int(3, r.rows - 4);
        const blocked = r.obstacles.some(function (o) { return o.tx === tx && o.ty === ty; });
        if (blocked) continue;
        if (Math.abs(tx - Math.floor(r.cols / 2)) <= 1 && Math.abs(ty - Math.floor(r.rows / 2)) <= 1) continue;
        const kind = trapKinds[rng.int(0, trapKinds.length - 1)];
        traps.push({ tx: tx, ty: ty, kind: kind, phase: rng.int(0, 119), armTimer: 0 });
      }
      r.traps = traps;
    }

    /* --- 8. Wave configuration for combat & challenge rooms --- */
    const worldScale = biomeIdx;
    for (const r of list) {
      if (r.type === 'combat' || r.type === 'challenge') {
        let waveCount;
        if (r.type === 'challenge') waveCount = 2;
        else if (stageNum >= 4) waveCount = rng.int(2, 3);
        else waveCount = rng.int(1, 3);
        const waves = [];
        for (let w = 0; w < waveCount; w++) {
          const baseCount = r.type === 'challenge' ? 5 : (stageNum >= 3 ? 4 : 3);
          const n = Math.min(9, baseCount + Math.floor(stageNum / 2) + worldScale + (w > 0 ? 1 : 0));
          const eliteChance = r.type === 'challenge'
            ? 0.5
            : (stageNum >= 2 ? 0.10 + stageNum * 0.05 + worldScale * 0.05 : 0);
          const entries = [];
          for (let i = 0; i < n; i++) {
            entries.push({ elite: rng.chance(eliteChance) });
          }
          // Mini-boss: one per dungeon from stage 3+, hiding in a later wave
          if (stageNum >= 3 && w === Math.min(1, waveCount - 1) && rng.chance(0.55)) {
            entries[Math.floor(rng.range(0, entries.length))].mini = true;
          }
          waves.push(entries);
        }
        r.waves = waves;
      }
    }

    /* --- 8b. Secret room: 15% chance, attached to a random combat room --- */
    if (rng.chance(0.15)) {
      const hosts = list.filter(function (r) { return r.type === 'combat'; });
      const hostRoom = hosts.length > 0 ? hosts[rng.int(0, hosts.length - 1)] : start;
      const freeDirs = DIRS.filter(function (d) {
        const nx = hostRoom.gx + d.dx;
        const ny = hostRoom.gy + d.dy;
        return nx >= 0 && nx <= 4 && ny >= 0 && ny <= 4 && !grid.has(key(nx, ny));
      });
      if (freeDirs.length > 0) {
        const dir = freeDirs[rng.int(0, freeDirs.length - 1)];
        const secret = createRoom(hostRoom.gx + dir.dx, hostRoom.gy + dir.dy);
        secret.type = 'secret';
        secret.cleared = true;
        secret.seen = false; // stays hidden until physically entered
        secret.size = 'small';
        secret.shape = 'square';
        secret.cols = ROOM_SHAPES[0].cols;
        secret.rows = ROOM_SHAPES[0].rows;
        secret.w = secret.cols * TILE;
        secret.h = secret.rows * TILE;
        hostRoom.doors[dir.name] = true;
        hostRoom.neighbors[dir.name] = secret.id;
        secret.doors[dir.opp] = true;
        secret.neighbors[dir.opp] = hostRoom.id;
        secret.hiddenEntry = true;
        list.push(secret);
        grid.set(key(secret.gx, secret.gy), secret);
        // note: createRoom already pushed into list; fix double push
        if (list[list.length - 1] === secret && list[list.length - 2] === secret) list.pop();
      }
    }

    /* --- 8c. Gate portal: later worlds require clearing all combat rooms --- */
    const portalRoom = list.find(function (r) { return r.type === 'portal'; });
    if (portalRoom && gatedPortal) portalRoom.gate = true;

    /* --- 9. Reveal neighbors of start room on the minimap --- */
    for (const dir of DIRS) {
      const nid = start.neighbors[dir.name];
      if (nid !== undefined) list[nid].seen = true;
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
      roomCount: list.length
    };
  }

  if (isNode) {
    module.exports = { generateDungeon, DIRS, ROOM_SHAPES, SPECIAL_TYPES };
  } else {
    root.DL = root.DL || {};
    root.DL.generateDungeon = generateDungeon;
    root.DL.DUNGEON_DIRS = DIRS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
