/* Dungeon Legends — Soul Knight Crisp Pixel Art Renderer (Canvas 2D) v3.1
 * Raised walls (top surface + front face + shadow), calm floors with subtle
 * detail, animated doors, camera that follows the player for big characters,
 * per-room background cache for a stable 60fps, corridors, death animations,
 * kill-combo HUD. */
(function (root) {
  'use strict';

  function drawTile(ctx, img, row, col, dx, dy, size) {
    if (!img) return;
    ctx.drawImage(img, col * 16, row * 16, 16, 16, dx, dy, size, size);
  }

  const PROP_COL = { crate: 0, barrel: 1, spike_down: 2, spike_up: 3, poison: 4, lava: 5, statue: 6, fountain: 7 };

  /* ---------------- Camera helpers ----------------
   * Zoom per-room so the room fills ~82% of one viewport axis (75–85% target),
   * clamped to a readable band. Camera then follows the player smoothly while
   * strictly clamped to the room bounds — the outer void is never exposed. */
  /* FIXED zoom: one constant scale for every room, corridor and stage. It depends only on the
     device class (short viewport edge), never on the map size — no zoom-to-fit, no jumps. */
  function fixedCameraScale(viewW, viewH) {
    return Math.max(0.85, Math.min(1.5, Math.min(viewW, viewH) / 400));
  }
  /* legacy shim: same constant (kept for callers/tests) */
  function calcCameraScale(viewW, availH, RW, RH) { return fixedCameraScale(viewW, availH); }
  function calcCameraRect(px, py, viewW, availH, rx0, ry0, rx1, ry1, scale) {
    const RW = rx1 - rx0, RH = ry1 - ry0;
    const halfW = Math.min(viewW, RW * scale) / (2 * scale);
    const halfH = Math.min(availH, RH * scale) / (2 * scale);
    let cx = rx0 + RW / 2, cy = ry0 + RH / 2;
    if (RW * scale > viewW) cx = Math.max(rx0 + halfW, Math.min(rx1 - halfW, px));
    if (RH * scale > availH) cy = Math.max(ry0 + halfH, Math.min(ry1 - halfH, py));
    return { x: cx, y: cy };
  }
  function calcCamera(px, py, viewW, availH, RW, RH, scale) {
    return calcCameraRect(px, py, viewW, availH, 0, 0, RW, RH, scale);
  }

  /* Outer void: dark gradient tinted by the biome + two slow parallax particle layers (screen space) */
  function drawVoid(ctx, camX, camY, viewW, viewH, biome, tick, lowFx) {
    const g = ctx.createLinearGradient(0, 0, 0, viewH);
    g.addColorStop(0, '#04060c');
    g.addColorStop(0.5, '#070a12');
    g.addColorStop(1, '#020308');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);
    if (biome && biome.bg) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = biome.bg;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }
    if (lowFx) return;
    const spanW = viewW + 240, spanH = viewH + 240;
    for (let layer = 0; layer < 2; layer++) {
      const f = layer === 0 ? 0.06 : 0.16;
      const n = layer === 0 ? 24 : 14;
      ctx.fillStyle = layer === 0 ? 'rgba(120,140,190,0.20)' : 'rgba(46,230,214,0.16)';
      const sz = layer === 0 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const bx = ((i * 137.5 + layer * 53) % 997) / 997;
        const by = ((i * 71.3 + layer * 29) % 991) / 991;
        let x = (bx * spanW - camX * f + tick * (0.04 + layer * 0.05)) % spanW;
        let y = (by * spanH - camY * f + tick * (0.02 + layer * 0.03)) % spanH;
        if (x < 0) x += spanW;
        if (y < 0) y += spanH;
        ctx.fillRect(x - 120, y - 120, sz, sz);
      }
    }
  }

  /* Canvas text font: monospace for latin pixel look, system sans (proper Arabic shaping) for Arabic */
  function uiFont(size, lang, bold) {
    return (bold === false ? '' : 'bold ') + size + 'px ' + (lang === 'ar' ? '"Noto Sans Arabic", "Segoe UI", system-ui, sans-serif' : 'monospace');
  }

  /* ---------------- Per-room background cache (static layer) ----------------
   * floor + walls + wall shadow + obstacles + secret cracks. Invalidated when
   * obstacles break (room.obsVersion) or a secret room gets visited. */
  function getBgCache(engine) {
    if (!engine._bgCache) engine._bgCache = new Map();
    return engine._bgCache;
  }

  /* ---------------- Geometry Dash neon toolkit (top-down perspective kept) ----------------
     Glow = layered strokes (wide faint → thin bright) instead of per-frame shadowBlur, so the
     look stays "shader-like" while the cost is zero at runtime (everything static is baked). */
  function neonLine(ctx, x0, y0, x1, y1, color, core) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.10; ctx.lineWidth = (core || 2) + 8; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = 0.22; ctx.lineWidth = (core || 2) + 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.lineWidth = core || 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function neonRect(ctx, x, y, w, h, color, core) {
    neonLine(ctx, x, y, x + w, y, color, core);
    neonLine(ctx, x + w, y, x + w, y + h, color, core);
    neonLine(ctx, x + w, y + h, x, y + h, color, core);
    neonLine(ctx, x, y + h, x, y, color, core);
  }

  /* Next Stage portal = independent 2×2 energy pad + purple/cyan neon vortex (rings + particles) */
  function drawNeonPortalPad(ctx, x, y, TILE, tick, alpha) {
    const half = TILE;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(12, 10, 30, 0.78)';
    ctx.fillRect(x - half, y - half, half * 2, half * 2);
    neonRect(ctx, x - half + 2, y - half + 2, half * 2 - 4, half * 2 - 4, '#00f7ff', 2);
    // yellow corner brackets (Geometry Dash block motif)
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffe600';
    const L = 12;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      const bx = x + c[0] * (half - 4), by = y + c[1] * (half - 4);
      ctx.fillRect(bx - (c[0] > 0 ? L : 0), by - (c[1] > 0 ? 2 : 0), L, 2);
      ctx.fillRect(bx - (c[0] > 0 ? 2 : 0), by - (c[1] > 0 ? L : 0), 2, L);
    });
    if (alpha >= 1) {
      const pulse = 1 + Math.sin(tick * 0.14) * 0.08;
      const g = ctx.createRadialGradient(x, y, 2, x, y, 34 * pulse);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.35, 'rgba(156,110,255,0.85)');
      g.addColorStop(0.75, 'rgba(0,247,255,0.35)');
      g.addColorStop(1, 'rgba(0,247,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 34 * pulse, 0, Math.PI * 2); ctx.fill();
      const rings = [
        { r: 26, w: 3, c: '#c06eff', sp: 0.03, gap: 1.1 },
        { r: 35, w: 2, c: '#00f7ff', sp: -0.05, gap: 0.7 },
        { r: 43, w: 2, c: '#ffffff', sp: 0.085, gap: 2.4 }
      ];
      rings.forEach(function (rg, i) {
        ctx.strokeStyle = rg.c; ctx.lineWidth = rg.w; ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(x, y, rg.r * pulse, tick * rg.sp + i, tick * rg.sp + i + Math.PI * 2 - rg.gap); ctx.stroke();
      });
      for (let i = 0; i < 12; i++) {
        const a = tick * 0.06 + i * (Math.PI * 2 / 12);
        const r = 40 + Math.sin(tick * 0.2 + i) * 4;
        ctx.fillStyle = i % 2 ? '#00f7ff' : '#e0c3ff';
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(tick * 0.3 + i);
        ctx.fillRect(x + Math.cos(a) * r - 2, y + Math.sin(a) * r - 2, 4, 4);
      }
    }
    ctx.restore();
  }

  /* Biome floor identity: same tile grid, different drawn detail per world (baked once per room) */
  function drawBiomeFloorDetail(ctx, biomeId, px, py, h, nA, nB) {
    const cx = px + 20, cy = py + 20;
    ctx.lineWidth = 1.5;
    switch (biomeId) {
      case 'forest':
        // dark grass tone + roots / leaves / tufts; sparse cyan/yellow geometric nodes
        ctx.fillStyle = 'rgba(8, 36, 18, 0.16)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 11 === 3) { ctx.strokeStyle = 'rgba(70, 48, 24, 0.75)'; ctx.beginPath(); ctx.moveTo(px + 6, py + 30); ctx.lineTo(px + 14, py + 22); ctx.lineTo(px + 12, py + 14); ctx.stroke(); }
        if (h % 13 === 6) { ctx.fillStyle = h % 26 === 6 ? '#c98b3a' : '#8a5230'; ctx.fillRect(px + 24, py + 12, 4, 2); ctx.fillRect(px + 27, py + 14, 2, 2); }
        if (h % 7 === 2) { ctx.strokeStyle = 'rgba(60, 120, 52, 0.9)'; ctx.beginPath(); ctx.moveTo(px + 10, py + 14); ctx.lineTo(px + 8, py + 7); ctx.moveTo(px + 12, py + 14); ctx.lineTo(px + 13, py + 6); ctx.moveTo(px + 14, py + 14); ctx.lineTo(px + 17, py + 8); ctx.stroke(); }
        if (h % 9 === 4) { ctx.fillStyle = h % 18 === 4 ? nA : nB; ctx.globalAlpha = 0.7; ctx.fillRect(cx - 2, cy - 2, 4, 4); ctx.globalAlpha = 1; }
        break;
      case 'castle':
        // gray/purple stone + arcane circles + chains
        ctx.fillStyle = 'rgba(70, 60, 110, 0.14)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 12 === 5) { ctx.strokeStyle = nA; ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8); ctx.stroke(); ctx.globalAlpha = 1; }
        if (h % 10 === 7) { ctx.strokeStyle = 'rgba(160, 160, 190, 0.6)'; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(px + 6, py + 10); ctx.lineTo(px + 30, py + 26); ctx.stroke(); ctx.setLineDash([]); }
        break;
      case 'volcano':
        // dark basalt + glowing lava cracks
        ctx.fillStyle = 'rgba(10, 6, 6, 0.22)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 8 === 3) { ctx.strokeStyle = '#ff6d00'; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(px + 5, py + 8); ctx.lineTo(px + 16, py + 18); ctx.lineTo(px + 12, py + 30); ctx.moveTo(px + 16, py + 18); ctx.lineTo(px + 30, py + 22); ctx.stroke(); ctx.globalAlpha = 0.35; ctx.lineWidth = 4; ctx.stroke(); ctx.lineWidth = 1.5; ctx.globalAlpha = 1; }
        break;
      case 'ice':
        ctx.fillStyle = 'rgba(40, 90, 140, 0.14)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 9 === 2) { ctx.strokeStyle = '#dff6ff'; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(px + 4, py + 26); ctx.lineTo(px + 18, py + 12); ctx.lineTo(px + 34, py + 16); ctx.stroke(); ctx.globalAlpha = 1; }
        if (h % 14 === 9) { ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 1, cy - 1, 3, 3); }
        break;
      case 'desert':
        ctx.fillStyle = 'rgba(120, 90, 40, 0.12)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 10 === 1) { ctx.fillStyle = h % 20 === 1 ? '#ffb300' : '#ffe600'; ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 5, cy); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; }
        if (h % 7 === 5) { ctx.strokeStyle = 'rgba(120, 90, 40, 0.7)'; ctx.beginPath(); ctx.moveTo(px + 6, py + 28); ctx.quadraticCurveTo(px + 20, py + 22, px + 34, py + 28); ctx.stroke(); }
        break;
      case 'underwater':
        ctx.fillStyle = 'rgba(10, 50, 90, 0.16)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 9 === 4) { ctx.strokeStyle = 'rgba(190, 240, 255, 0.7)'; ctx.beginPath(); ctx.arc(px + 12 + (h % 3) * 8, py + 14, 2.5, 0, Math.PI * 2); ctx.stroke(); }
        if (h % 11 === 8) { ctx.strokeStyle = nA; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(px + 4, py + 22); ctx.quadraticCurveTo(px + 14, py + 14, px + 24, py + 22); ctx.quadraticCurveTo(px + 32, py + 28, px + 38, py + 20); ctx.stroke(); ctx.globalAlpha = 1; }
        break;
      case 'space':
        if (h % 10 === 6) { ctx.strokeStyle = '#ffe600'; ctx.beginPath(); ctx.moveTo(px + 8, py + 24); ctx.lineTo(px + 14, py + 14); ctx.lineTo(px + 20, py + 24); ctx.lineTo(px + 26, py + 14); ctx.stroke(); }
        if (h % 13 === 10) { ctx.strokeStyle = '#ff1744'; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(px + 4, py + 10); ctx.lineTo(px + 36, py + 10); ctx.stroke(); ctx.globalAlpha = 1; }
        break;
      case 'haunted':
        ctx.fillStyle = 'rgba(70, 30, 110, 0.16)';
        ctx.fillRect(px, py, 40, 40);
        if (h % 12 === 9) { ctx.fillStyle = '#fff59d'; ctx.fillRect(cx - 1, cy - 4, 3, 3); ctx.fillStyle = '#e8e4d8'; ctx.fillRect(cx - 2, cy - 1, 4, 6); }
        if (h % 10 === 3) { ctx.fillStyle = 'rgba(200, 170, 255, 0.25)'; ctx.beginPath(); ctx.arc(px + 14, py + 20, 7, 0, Math.PI * 2); ctx.fill(); }
        break;
      default:
        break;
    }
  }

  function buildRoomBg(engine, room, tileRow, tilesImg) {
    const RW = room.w, RH = room.h;
    const TILE = engine.TILE;
    const COLS = room.cols, ROWS = room.rows;
    const cMid = Math.floor(COLS / 2);
    const rMid = Math.floor(ROWS / 2);
    const cv = (typeof document !== 'undefined') ? document.createElement('canvas') : null;
    if (!cv) return null;
    cv.width = RW; cv.height = RH;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Floor + walls from the room's shape mask
    const floorSet = new Set((room.floor || []).map(function (f) { return f[0] + ',' + f[1]; }));
    const waterSet = new Set((room.water || []).map(function (f) { return f[0] + ',' + f[1]; }));
    const doorTileSet = new Set();
    ['N', 'S', 'E', 'W'].forEach(function (dir) {
      (room.doorTiles[dir] || []).forEach(function (t) { doorTileSet.add(t[0] + ',' + t[1]); });
    });

    const biome2 = root.DL.SKData ? root.DL.SKData.getBiome(engine.state.biomeIdx) : null;
    const flavor = ((biome2 && biome2.index) || 0) % 4; // 0 woods, 1 desert, 2 ice, 3 lava

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const px = c * TILE;
        const py = r * TILE;
        const ck = c + ',' + r;
        const isEdge = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1;
        const isDoorTile = doorTileSet.has(ck);
        const isFloor = floorSet.size === 0 ? true : floorSet.has(ck);
        const isWater = waterSet.has(ck);

        if (isDoorTile) {
          // door frame behind the animated door overlay
          drawTile(ctx, tilesImg, tileRow, 5, px, py, TILE);
          continue;
        }
        if (!isFloor && !isWater) {
          // ---- raised wall with visible thickness (2.5D): front brick face + top cap ----
          const floorBelow = floorSet.has(c + ',' + (r + 1));
          const floorAbove = floorSet.has(c + ',' + (r - 1));
          if (floorBelow || (isEdge && r === 0)) {
            // south-facing wall: brick face + stone cap + highlight + dark seam
            drawTile(ctx, tilesImg, tileRow, 5, px, py, TILE);
            ctx.fillStyle = '#414a5e'; ctx.fillRect(px, py, TILE, 7);
            ctx.fillStyle = '#525c72'; ctx.fillRect(px, py, TILE, 4);
            ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(px, py, TILE, 1);
            ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(px, py + 7, TILE, 2);
            if (c === 0) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px, py, 3, TILE); }
            if (c === COLS - 1) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px + TILE - 3, py, 3, TILE); }
          } else {
            // top-cap wall (seen from above): chunky slab with highlight + dark base
            drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE);
            ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px, py, TILE, 3);
            ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px, py + TILE - 4, TILE, 4);
            if (floorAbove) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(px, py, TILE, TILE); }
            // subtle brick joints on the cap
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(px + ((c + r) % 2 ? 6 : TILE - 10), py + TILE / 2 - 1, 4, 2);
          }
          continue;
        }
        if (isWater) {
          // water pool (islands gap)
          ctx.fillStyle = '#1a5276';
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = '#21618c';
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 6);
          ctx.fillStyle = 'rgba(174, 224, 247, 0.25)';
          ctx.fillRect(px + 4, py + 3, TILE - 10, 3);
          continue;
        }
        // الحافة المرتفعة (حصينة): شريط إضاءة يوحي بالارتفاع
        if (room.high && room.high.length && ((c <= 2) || (c >= COLS - 3) || (r <= 2) || (r >= ROWS - 3)) && room.shapeKind === 'fortress') {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
          ctx.fillRect(px, py, TILE, 5);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
          ctx.fillRect(px, py + TILE - 6, TILE, 6);
        }
        // ---- floor: varied tiles + sparse organic detail (no obvious grid) ----
        const hash = (r * 31 + c * 17 + ((r * c) % 7)) % 97;
        let tileCol = 0;
        if (hash % 23 === 3) tileCol = 1;
        else if (hash % 31 === 7) tileCol = 2;
        else if (hash % 29 === 13) tileCol = 3;
        drawTile(ctx, tilesImg, tileRow, tileCol, px, py, TILE);

        ctx.save();
        if (flavor === 1) {
          // desert: pebbles + sand cracks + bone fleck
          if (hash % 13 === 5) {
            ctx.fillStyle = 'rgba(190, 168, 122, 0.85)';
            ctx.fillRect(px + 5, py + 9, 3, 2); ctx.fillRect(px + 10, py + 14, 2, 2);
          }
          if (hash % 17 === 11) {
            ctx.strokeStyle = 'rgba(96, 74, 46, 0.6)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px + 4, py + 4); ctx.lineTo(px + 12, py + 12); ctx.lineTo(px + 10, py + 22); ctx.stroke();
          }
        } else if (flavor === 2) {
          // ice: sparkle + pale crack
          if (hash % 13 === 5) { ctx.fillStyle = 'rgba(220, 245, 255, 0.8)'; ctx.fillRect(px + 7, py + 8, 2, 2); ctx.fillRect(px + 12, py + 5, 1, 1); }
          if (hash % 17 === 11) {
            ctx.strokeStyle = 'rgba(150, 200, 235, 0.5)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px + 3, py + 20); ctx.lineTo(px + 14, py + 9); ctx.lineTo(px + 24, py + 16); ctx.stroke();
          }
        } else if (flavor === 3) {
          // lava: ember flecks + charred cracks
          if (hash % 13 === 5) { ctx.fillStyle = 'rgba(255, 110, 40, 0.55)'; ctx.fillRect(px + 8, py + 12, 2, 2); }
          if (hash % 17 === 11) {
            ctx.strokeStyle = 'rgba(30, 12, 8, 0.7)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px + 5, py + 6); ctx.lineTo(px + 13, py + 15); ctx.lineTo(px + 8, py + 24); ctx.stroke();
          }
        } else {
          // woods: grass tufts, wildflowers, fallen leaves, moss patches
          if (hash % 13 === 5) {
            ctx.strokeStyle = 'rgba(88, 138, 62, 0.9)'; ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px + 8, py + 14); ctx.lineTo(px + 6, py + 8);
            ctx.moveTo(px + 9, py + 14); ctx.lineTo(px + 10, py + 7);
            ctx.moveTo(px + 10, py + 14); ctx.lineTo(px + 13, py + 9);
            ctx.stroke();
          }
          if (hash % 19 === 8) {
            ctx.fillStyle = hash % 38 < 19 ? '#e9b44c' : '#d66ba0';
            ctx.fillRect(px + 20, py + 10, 2, 2);
            ctx.strokeStyle = 'rgba(88, 138, 62, 0.8)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(px + 21, py + 12); ctx.lineTo(px + 21, py + 18); ctx.stroke();
          }
          if (hash % 23 === 14) {
            ctx.fillStyle = 'rgba(150, 92, 40, 0.75)';
            ctx.fillRect(px + 12, py + 22, 4, 2); ctx.fillRect(px + 16, py + 20, 2, 2);
          }
          if (hash % 29 === 17) {
            ctx.fillStyle = 'rgba(70, 110, 52, 0.5)';
            ctx.fillRect(px + 4, py + 4, 6, 4); ctx.fillRect(px + 6, py + 2, 4, 3);
          }
        }
        // stone cracks on any biome
        if (hash % 31 === 21) {
          ctx.strokeStyle = 'rgba(20, 16, 12, 0.45)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(px + TILE - 6, py + 3); ctx.lineTo(px + TILE - 14, py + 13); ctx.lineTo(px + TILE - 8, py + 24); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // ---- Geometry Dash neon layer (static, baked): floor grid + circuit details + neon edge
    //      borders (cyan/turquoise + yellow) + bold wall outlines with neon trim + decor shapes ----
    const neonPair = (biome2 && biome2.neon) || ['#00f7ff', '#ffe600'];
    const nA = neonPair[0], nB = neonPair[1];
    const wallAt = function (c, r) {
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return false;
      const k = c + ',' + r;
      return !floorSet.has(k) && !waterSet.has(k) && !doorTileSet.has(k);
    };
    const floorOrDoor = function (c, r) {
      const k = c + ',' + r;
      return floorSet.has(k) || doorTileSet.has(k);
    };
    (room.floor || []).forEach(function (f) {
      const c = f[0], r = f[1];
      const px = c * TILE, py = r * TILE;
      const h = (r * 31 + c * 17 + ((r * c) % 7)) % 97;
      // tile grid (keeps the green floor grid readable)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
      ctx.fillRect(px + TILE - 1, py, 1, TILE);
      ctx.fillRect(px, py + TILE - 1, TILE, 1);
      // per-biome floor detail (shape/pattern per world — the forest stays a forest, not a circuit board)
      const interior = floorOrDoor(c + 1, r) && floorOrDoor(c - 1, r) && floorOrDoor(c, r + 1) && floorOrDoor(c, r - 1);
      if (interior) drawBiomeFloorDetail(ctx, biome2 ? biome2.id : 'forest', px, py, h, nA, nB);
      // small glowing neon nodes at grid intersections (every 4 tiles)
      if (interior && c % 4 === 0 && r % 4 === 0) {
        ctx.fillStyle = nA; ctx.globalAlpha = 0.55;
        ctx.fillRect(px - 2, py - 2, 5, 5);
        ctx.globalAlpha = 0.9; ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, py - 1, 2, 2);
        ctx.globalAlpha = 1;
      }
      // neon border along every floor edge that touches a wall
      if (wallAt(c, r - 1)) neonLine(ctx, px + 1, py + 2, px + TILE - 1, py + 2, nA, 2);
      if (wallAt(c, r + 1)) neonLine(ctx, px + 1, py + TILE - 2, px + TILE - 1, py + TILE - 2, nA, 2);
      if (wallAt(c - 1, r)) neonLine(ctx, px + 2, py + 1, px + 2, py + TILE - 1, nB, 2);
      if (wallAt(c + 1, r)) neonLine(ctx, px + TILE - 2, py + 1, px + TILE - 2, py + TILE - 1, nB, 2);
      // neon decor shapes (triangles / diamonds) hugging the walls — never block movement
      const sides = [];
      if (wallAt(c, r - 1)) sides.push([0, -1]);
      if (wallAt(c, r + 1)) sides.push([0, 1]);
      if (wallAt(c - 1, r)) sides.push([-1, 0]);
      if (wallAt(c + 1, r)) sides.push([1, 0]);
      if (sides.length > 0 && h % 4 === 1) {
        const sd = sides[h % sides.length];
        const cx = px + TILE / 2 + sd[0] * 11, cy = py + TILE / 2 + sd[1] * 11;
        ctx.fillStyle = h % 8 === 1 ? nB : nA;
        ctx.globalAlpha = 0.85;
        if (h % 3 === 0) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 4, cy); ctx.closePath(); ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(cx - sd[0] * 4 - (sd[1] ? 5 : 0), cy - sd[1] * 4 - (sd[0] ? 5 : 0));
          ctx.lineTo(cx - sd[0] * 4 + (sd[1] ? 5 : 0), cy - sd[1] * 4 + (sd[0] ? 5 : 0));
          ctx.lineTo(cx + sd[0] * 5, cy + sd[1] * 5);
          ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    });
    // bold geometric wall blocks: thick black outline on the floor-facing side + neon trim + bevel
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!wallAt(c, r)) continue;
        const px = c * TILE, py = r * TILE;
        const touches = floorOrDoor(c + 1, r) || floorOrDoor(c - 1, r) || floorOrDoor(c, r + 1) || floorOrDoor(c, r - 1) ||
                        floorOrDoor(c + 1, r + 1) || floorOrDoor(c - 1, r - 1) || floorOrDoor(c + 1, r - 1) || floorOrDoor(c - 1, r + 1);
        if (!touches) continue;
        // bevel: raised block look
        ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(px, py, TILE, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(px, py + TILE - 3, TILE, 3);
        const trim = (floorOrDoor(c, r + 1) || floorOrDoor(c, r - 1)) ? nA : nB;
        if (floorOrDoor(c, r - 1)) { ctx.fillStyle = '#000'; ctx.fillRect(px, py, TILE, 3); ctx.fillStyle = trim; ctx.globalAlpha = 0.9; ctx.fillRect(px, py + 3, TILE, 2); }
        if (floorOrDoor(c, r + 1)) {
          // 2.5D depth: dark front face + neon top cap + soft shadow onto the floor below
          ctx.fillStyle = 'rgba(8, 10, 18, 0.5)'; ctx.fillRect(px, py + TILE - 14, TILE, 11);
          ctx.fillStyle = '#000'; ctx.fillRect(px, py + TILE - 3, TILE, 3);
          ctx.fillStyle = trim; ctx.globalAlpha = 0.9; ctx.fillRect(px, py + TILE - 5, TILE, 2);
          ctx.globalAlpha = 0.55; ctx.fillStyle = '#ffffff'; ctx.fillRect(px, py + TILE - 14, TILE, 1);
          ctx.globalAlpha = 1;
          // baked equalizer trim (decor only) on inner wall faces
          if (r !== 0 && !doorTileSet.has(c + ',' + r)) {
            ctx.fillStyle = trim; ctx.globalAlpha = 0.4;
            const nBars = 5;
            for (let b = 0; b < nBars; b++) {
              const bh = 2 + ((c * 7 + b * 13 + r * 3) % 5);
              ctx.fillRect(px + 3 + b * 8, py + TILE - 6 - bh, 4, bh);
            }
            ctx.globalAlpha = 1;
          }
        }
        if (floorOrDoor(c - 1, r)) { ctx.fillStyle = '#000'; ctx.fillRect(px, py, 3, TILE); ctx.fillStyle = trim; ctx.globalAlpha = 0.9; ctx.fillRect(px + 3, py, 2, TILE); }
        if (floorOrDoor(c + 1, r)) { ctx.fillStyle = '#000'; ctx.fillRect(px + TILE - 3, py, 3, TILE); ctx.fillStyle = trim; ctx.globalAlpha = 0.9; ctx.fillRect(px + TILE - 5, py, 2, TILE); }
        ctx.globalAlpha = 1;
      }
    }

    // ---- Ambient occlusion: soft drop shadows cast onto the floor by walls ----
    (room.floor || []).forEach(function (f) {
      const c = f[0], r = f[1];
      const px = c * TILE, py = r * TILE;
      const isWall = function (cc, rr) {
        if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) return true; // outside = wall
        const k = cc + ',' + rr;
        return !floorSet.has(k) && !waterSet.has(k) && !doorTileSet.has(k);
      };
      if (isWall(c, r - 1)) {
        const g = ctx.createLinearGradient(px, py, px, py + TILE * 0.6);
        g.addColorStop(0, 'rgba(0,0,0,0.52)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE * 0.6);
      }
      if (isWall(c - 1, r)) {
        const g = ctx.createLinearGradient(px, py, px + TILE * 0.3, py);
        g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(px, py, TILE * 0.3, TILE);
      }
      if (isWall(c + 1, r)) {
        const g = ctx.createLinearGradient(px + TILE, py, px + TILE * 0.7, py);
        g.addColorStop(0, 'rgba(0,0,0,0.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(px + TILE * 0.7, py, TILE * 0.3, TILE);
      }
    });

    // ---- Warm radial glow around each torch (baked light) ----
    (room.decor || []).forEach(function (d) {
      if (d.kind !== 'torch') return;
      const gx = d.tx * TILE + TILE / 2;
      const gy = d.ty * TILE + 10;
      const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, TILE * 1.3);
      g.addColorStop(0, 'rgba(255, 170, 60, 0.16)');
      g.addColorStop(0.6, 'rgba(255, 140, 40, 0.06)');
      g.addColorStop(1, 'rgba(255, 120, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(gx, gy, TILE * 1.3, 0, Math.PI * 2); ctx.fill();
    });

    // Edge decorations: torches, banners, skulls, roots, water pools
    (room.decor || []).forEach(function (d) {
      const px = d.tx * TILE;
      const py = d.ty * TILE;
      if (d.kind === 'torch') {
        ctx.fillStyle = '#5b3a1e';
        ctx.fillRect(px + TILE / 2 - 2, py + 6, 4, 14);
        ctx.fillStyle = '#ff9100';
        ctx.fillRect(px + TILE / 2 - 3, py + 2, 6, 6);
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(px + TILE / 2 - 2, py + 3, 4, 4);
      } else if (d.kind === 'banner') {
        ctx.fillStyle = '#8a2b3c';
        ctx.fillRect(px + TILE / 2 - 6, py + 4, 12, 26);
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(px + TILE / 2 - 4, py + 7, 8, 4);
        ctx.fillRect(px + TILE / 2 - 4, py + 14, 8, 4);
        ctx.fillStyle = '#5b1a28';
        ctx.fillRect(px + TILE / 2 - 6, py + 28, 12, 4);
      } else if (d.kind === 'skull') {
        ctx.fillStyle = '#e8e4d8';
        ctx.fillRect(px + TILE / 2 - 5, py + TILE / 2 - 4, 10, 8);
        ctx.fillStyle = '#2a2028';
        ctx.fillRect(px + TILE / 2 - 3, py + TILE / 2 - 2, 2, 3);
        ctx.fillRect(px + TILE / 2 + 1, py + TILE / 2 - 2, 2, 3);
      } else if (d.kind === 'root') {
        ctx.strokeStyle = '#4a3220';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 4, py + 4);
        ctx.lineTo(px + 8, py + 10);
        ctx.lineTo(px + 6, py + 14);
        ctx.moveTo(px + 12, py + 6);
        ctx.lineTo(px + 9, py + 12);
        ctx.stroke();
      } else if (d.kind === 'crystal') {
        ctx.fillStyle = 'rgba(140, 220, 255, 0.7)';
        ctx.beginPath();
        ctx.moveTo(px + TILE / 2, py + 4);
        ctx.lineTo(px + TILE / 2 + 5, py + 12);
        ctx.lineTo(px + TILE / 2, py + 13);
        ctx.lineTo(px + TILE / 2 - 5, py + 12);
        ctx.closePath(); ctx.fill();
      } else if (d.kind === 'shell') {
        ctx.fillStyle = '#f5cba7';
        ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 5, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#ca6f1e';
        ctx.fillRect(px + TILE / 2 - 5, py + TILE / 2 - 1, 10, 2);
      } else if (d.kind === 'water') {
        ctx.fillStyle = 'rgba(33, 97, 140, 0.65)';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2, TILE * 0.4, TILE * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(174, 224, 247, 0.3)';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2 - 4, py + TILE / 2 - 3, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'crack') {
        ctx.strokeStyle = 'rgba(16, 12, 10, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 5, py + 8);
        ctx.lineTo(px + 14, py + 16);
        ctx.lineTo(px + 10, py + 28);
        ctx.moveTo(px + 14, py + 16);
        ctx.lineTo(px + 24, py + 22);
        ctx.stroke();
      } else if (d.kind === 'stain') {
        ctx.fillStyle = 'rgba(52, 84, 48, 0.4)';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2 + 2, py + TILE / 2 + 2, TILE * 0.32, TILE * 0.24, 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(70, 110, 60, 0.32)';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2 - 4, py + TILE / 2 - 2, TILE * 0.18, TILE * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'ash') {
        ctx.fillStyle = 'rgba(120, 114, 108, 0.5)';
        ctx.fillRect(px + 6, py + 10, 3, 2); ctx.fillRect(px + 16, py + 6, 2, 2);
        ctx.fillRect(px + 22, py + 20, 3, 2); ctx.fillRect(px + 10, py + 26, 2, 2);
        ctx.fillStyle = 'rgba(160, 152, 144, 0.4)';
        ctx.fillRect(px + 12, py + 14, 2, 2); ctx.fillRect(px + 26, py + 12, 2, 2);
      }
    });

    // Obstacle props: pillars / crates / barrels / rocks / bushes (detailed, grounded)
    room.obstacles.forEach(function (o) {
      if (o.alive === false) return;
      const px = o.tx * TILE;
      const py = o.ty * TILE;
      // drop shadow under props
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(px + TILE / 2, py + TILE - 6, TILE * 0.42, TILE * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      if (o.kind === 'pillar') {
        drawTile(ctx, tilesImg, tileRow, 6, px, py, TILE);
        ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(px + 5, py + 2, 4, TILE - 6);
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(px + TILE - 8, py + 2, 5, TILE - 6);
        ctx.fillStyle = '#3a4150'; ctx.fillRect(px + 2, py + TILE - 7, TILE - 4, 5);
      } else if (o.kind === 'crate') {
        drawTile(ctx, tilesImg, tileRow, 7, px, py, TILE);
        // planks + metal corners + top highlight
        ctx.strokeStyle = 'rgba(70, 42, 16, 0.8)'; ctx.lineWidth = 2;
        ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
        ctx.beginPath();
        ctx.moveTo(px + 4, py + TILE / 2); ctx.lineTo(px + TILE - 4, py + TILE / 2);
        ctx.stroke();
        ctx.fillStyle = '#3d3f46';
        ctx.fillRect(px + 2, py + 2, 6, 6); ctx.fillRect(px + TILE - 8, py + 2, 6, 6);
        ctx.fillRect(px + 2, py + TILE - 8, 6, 6); ctx.fillRect(px + TILE - 8, py + TILE - 8, 6, 6);
        ctx.fillStyle = 'rgba(255, 224, 150, 0.3)'; ctx.fillRect(px + 4, py + 4, TILE - 8, 3);
      } else if (o.kind === 'barrel') {
        drawTile(ctx, tilesImg, 4, PROP_COL.barrel, px, py, TILE);
        ctx.fillStyle = 'rgba(40, 26, 12, 0.85)';
        ctx.fillRect(px + 3, py + TILE * 0.3, TILE - 6, 3);
        ctx.fillRect(px + 3, py + TILE * 0.66, TILE - 6, 3);
        ctx.fillStyle = 'rgba(255, 224, 150, 0.28)'; ctx.fillRect(px + 7, py + 5, 4, TILE - 10);
      } else if (o.kind === 'rock') {
        // breakable boulder with cracks
        ctx.fillStyle = '#7d838d';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2 - 2, TILE * 0.4, TILE * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#99a0ab';
        ctx.beginPath(); ctx.ellipse(px + TILE / 2 - 4, py + TILE / 2 - 7, TILE * 0.2, TILE * 0.15, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(30, 30, 36, 0.75)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px + 10, py + 12); ctx.lineTo(px + 18, py + 22); ctx.lineTo(px + 14, py + 32); ctx.stroke();
        ctx.strokeStyle = '#2a2d33'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2 - 2, TILE * 0.4, TILE * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (o.kind === 'bush') {
        // leafy bush with berries (strong contrast vs floor)
        ctx.fillStyle = '#2e6b34';
        ctx.beginPath();
        ctx.arc(px + TILE * 0.38, py + TILE * 0.55, TILE * 0.26, 0, Math.PI * 2);
        ctx.arc(px + TILE * 0.62, py + TILE * 0.55, TILE * 0.26, 0, Math.PI * 2);
        ctx.arc(px + TILE * 0.5, py + TILE * 0.4, TILE * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3d8a45';
        ctx.beginPath(); ctx.arc(px + TILE * 0.45, py + TILE * 0.42, TILE * 0.17, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e0455a';
        ctx.fillRect(px + TILE * 0.35, py + TILE * 0.5, 3, 3);
        ctx.fillRect(px + TILE * 0.58, py + TILE * 0.42, 3, 3);
        ctx.fillRect(px + TILE * 0.5, py + TILE * 0.62, 3, 3);
      }
    });

    // Secret doors: cracked-wall look until the secret room is entered
    for (const dirName of ['N', 'S', 'E', 'W']) {
      const nid = room.neighbors[dirName];
      if (nid === undefined) continue;
      const nb = engine.state.dungeon.rooms[nid];
      if (!nb || nb.type !== 'secret' || nb.visited) continue;
      const crackTile = function (px, py) {
        drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE);
        ctx.strokeStyle = 'rgba(10, 8, 16, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 8, py + 6);
        ctx.lineTo(px + 18, py + 18);
        ctx.lineTo(px + 12, py + 32);
        ctx.moveTo(px + 18, py + 18);
        ctx.lineTo(px + 30, py + 24);
        ctx.stroke();
      };
      (room.doorTiles[dirName] || []).forEach(function (t) { crackTile(t[0] * TILE, t[1] * TILE); });
    }

    // ---- Edge vignette: dark fog closing in around the room walls ----
    const VG = 40;
    const vgTop = ctx.createLinearGradient(0, 0, 0, VG);
    vgTop.addColorStop(0, 'rgba(2, 3, 8, 0.5)'); vgTop.addColorStop(1, 'rgba(2, 3, 8, 0)');
    ctx.fillStyle = vgTop; ctx.fillRect(0, 0, RW, VG);
    const vgBot = ctx.createLinearGradient(0, RH, 0, RH - VG);
    vgBot.addColorStop(0, 'rgba(2, 3, 8, 0.5)'); vgBot.addColorStop(1, 'rgba(2, 3, 8, 0)');
    ctx.fillStyle = vgBot; ctx.fillRect(0, RH - VG, RW, VG);
    const vgL = ctx.createLinearGradient(0, 0, VG, 0);
    vgL.addColorStop(0, 'rgba(2, 3, 8, 0.45)'); vgL.addColorStop(1, 'rgba(2, 3, 8, 0)');
    ctx.fillStyle = vgL; ctx.fillRect(0, 0, VG, RH);
    const vgR = ctx.createLinearGradient(RW, 0, RW - VG, 0);
    vgR.addColorStop(0, 'rgba(2, 3, 8, 0.45)'); vgR.addColorStop(1, 'rgba(2, 3, 8, 0)');
    ctx.fillStyle = vgR; ctx.fillRect(RW - VG, 0, VG, RH);

    return cv;
  }

  function wallAtCached(room, c, r) {
    if (!room._fsCache) {
      room._fsCache = new Set((room.floor || []).map(function (f) { return f[0] + ',' + f[1]; }));
      room._wCache = new Set((room.water || []).map(function (f) { return f[0] + ',' + f[1]; }));
      room._dCache = new Set();
      ['N', 'S', 'E', 'W'].forEach(function (dir) { (room.doorTiles[dir] || []).forEach(function (t) { room._dCache.add(t[0] + ',' + t[1]); }); });
    }
    const k = c + ',' + r;
    return !room._fsCache.has(k) && !room._wCache.has(k) && !room._dCache.has(k);
  }
  function floorOrDoorCached(room, c, r) {
    if (!room._fsCache) wallAtCached(room, 0, 0);
    const k = c + ',' + r;
    return room._fsCache.has(k) || room._dCache.has(k);
  }

  /* ---------------- Corridor scene ---------------- */
  function drawCorridor(ctx, engine, st, lang) {
    const Art = root.DL.SKArt;
    const tilesImg = Art && Art.images.sk_tiles;
    const biome = root.DL.SKData.getBiome(st.biomeIdx);
    const tileRow = biome.tileRow !== undefined ? biome.tileRow : biome.index;
    const TILE = engine.TILE;
    const dir = st.corridor.dir;
    const horiz = dir === 'E' || dir === 'W';
    const CW = (horiz ? 7 : 4) * TILE;
    const CH = (horiz ? 4 : 7) * TILE;
    const prog = st.corridor.t / st.corridor.dur;

    // corridor floor
    for (let r = 1; r < CH / TILE - 1; r++) {
      for (let c = 1; c < CW / TILE - 1; c++) {
        drawTile(ctx, tilesImg, tileRow, (r + c) % 2 === 0 ? 0 : 1, c * TILE, r * TILE, TILE);
      }
    }
    // corridor walls: north face + south top (horizontal) / side tops (vertical)
    if (horiz) {
      for (let c = 0; c < CW / TILE; c++) {
        drawTile(ctx, tilesImg, tileRow, 5, c * TILE, 0, TILE);
        drawTile(ctx, tilesImg, tileRow, 4, c * TILE, CH - TILE, TILE);
      }
    } else {
      for (let r = 0; r < CH / TILE; r++) {
        drawTile(ctx, tilesImg, tileRow, 10, 0, r * TILE, TILE);
        drawTile(ctx, tilesImg, tileRow, 10, CW - TILE, r * TILE, TILE);
      }
    }
    // shadow under north face
    if (horiz) {
      for (let c = 0; c < CW / TILE; c++) drawTile(ctx, tilesImg, 4, 11, c * TILE, TILE, TILE);
    }

    // exit door (animated open glow) at the far end
    const doorPulse = 1 + Math.sin(st.tick * 0.2) * 0.15;
    ctx.save();
    if (dir === 'E') ctx.translate(CW - TILE * 0.6, CH / 2);
    else if (dir === 'W') ctx.translate(TILE * 0.6, CH / 2);
    else if (dir === 'S') ctx.translate(CW / 2, CH - TILE * 0.6);
    else ctx.translate(CW / 2, TILE * 0.6);
    ctx.fillStyle = 'rgba(46, 160, 168, ' + (0.35 * doorPulse) + ')';
    ctx.beginPath(); ctx.arc(0, 0, 26 * doorPulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // player walking through + pet + shadow
    const p = st.player;
    if (p) {
      const from = dir === 'E' || dir === 'S' ? 0.12 : 0.88;
      const to = dir === 'E' || dir === 'S' ? 0.88 : 0.12;
      const pos = from + (to - from) * prog;
      let px, py;
      if (dir === 'E') { px = pos * CW; py = CH / 2; }
      else if (dir === 'W') { px = pos * CW; py = CH / 2; }
      else if (dir === 'S') { px = CW / 2; py = pos * CH; }
      else { px = CW / 2; py = pos * CH; }
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(px, py + 16, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      const Art = root.DL.SKArt;
      const heroImg = Art && Art.images.sk_heroes;
      const hm = Art && Art.sprite('hero_' + p.heroId + (p.skinId ? '_' + p.skinId : ''));
      if (heroImg && hm) {
        const frameIdx = 2 + (Math.floor(p.anim) % 2); // walk cycle
        const fr = hm.frames[frameIdx];
        const facing = dir === 'W' || dir === 'N' ? -1 : 1;
        ctx.save();
        ctx.translate(px, py);
        if (facing < 0) ctx.scale(-1, 1);
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], -24, -28, 48, 48);
        ctx.restore();
      }
      if (st.pet) {
        const pm = Art && Art.sprite(st.pet.skinKey || ('pet_' + st.pet.id));
        const petImg = Art && Art.images.sk_heroes;
        if (petImg && pm) {
          const fr = pm.frames[Math.floor(st.pet.anim) % pm.frames.length];
          const ox = dir === 'E' || dir === 'W' ? -6 : -26;
          const oy = dir === 'E' || dir === 'W' ? -24 : -6;
          ctx.drawImage(petImg, fr[0], fr[1], fr[2], fr[3], px + ox, py + oy, 32, 32);
        }
      }
    }
    return { CW: CW, CH: CH };
  }

  /* ---------------- Main render ---------------- */
  function renderSK(ctx, engine, viewW, viewH, lang) {
    const Art = root.DL.SKArt;
    const Data = root.DL.SKData;
    const st = engine.state;
    const TILE = engine.TILE;

    const room = engine.currentRoom();
    const isHub = st.scene === 'hub' || !room;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // ---------- Corridor scene replaces the room ----------
    if (st.corridor && !isHub) {
      const biome = Data.getBiome(st.biomeIdx);
      ctx.fillStyle = biome.bg;
      ctx.fillRect(0, 0, viewW, viewH);
      const dir = st.corridor.dir;
      const horiz = dir === 'E' || dir === 'W';
      const CW = (horiz ? 7 : 4) * TILE;
      const CH = (horiz ? 4 : 7) * TILE;
      let cs = Math.min(viewW / CW, viewH / CH);
      if (cs > 2.2) cs = 2.2;
      const cox = (viewW - CW * cs) / 2;
      const coy = (viewH - CH * cs) / 2;
      ctx.translate(cox, coy);
      ctx.scale(cs, cs);
      drawCorridor(ctx, engine, st, lang);
      ctx.restore();
      return { ox: cox, oy: coy, scale: cs, boss: null, corridor: true };
    }

    const RW = isHub ? engine.ROOM_W : room.w;
    const RH = isHub ? engine.ROOM_H : room.h;
    const COLS = isHub ? engine.ROOM_COLS : room.cols;
    const ROWS = isHub ? engine.ROOM_ROWS : room.rows;

    const biome = Data.getBiome(st.biomeIdx);
    const tileRow = biome.tileRow !== undefined ? biome.tileRow : biome.index;
    const tilesImg = Art && Art.images.sk_tiles;
    const heroImg = Art && Art.images.sk_heroes;
    const enImg = Art && Art.images.sk_enemies;
    const bossImg = Art && Art.images.sk_bosses;
    const wpnImg = Art && Art.images.sk_weapons;
    const itemImg = Art && Art.images.sk_items;

    const cMid = Math.floor(COLS / 2);
    const rMid = Math.floor(ROWS / 2);

    // ---------- Camera: FIXED zoom + smooth lerp follow, softly clamped to the room (or to both
    //            rooms during a door walk). Never zooms, never snaps while walking through a door ----------
    const topInset = st.scene === 'dungeon' ? 52 : 10;
    const botInset = st.scene === 'dungeon' ? 92 : 10;
    const availH = viewH - topInset - botInset;
    const scale = fixedCameraScale(viewW, viewH);
    const fp = st.player;
    const tr = st.transition;
    if (!st.cam) st.cam = { x: 0, y: 0, id: null };
    if (tr && st.dungeon && st.dungeon.rooms[tr.fromId] && st.dungeon.rooms[tr.toId]) {
      // حدود الكاميرا: اتحاد كل الغرف المرسومة أثناء المشي (غرفتان أو ثلاث عبر الممر)
      let rx0, ry0, rx1, ry1;
      if (tr.rooms) {
        rx0 = Infinity; ry0 = Infinity; rx1 = -Infinity; ry1 = -Infinity;
        tr.rooms.forEach(function (rm) {
          const R = st.dungeon.rooms[rm.id];
          if (!R) return;
          rx0 = Math.min(rx0, rm.ox); ry0 = Math.min(ry0, rm.oy);
          rx1 = Math.max(rx1, rm.ox + R.w); ry1 = Math.max(ry1, rm.oy + R.h);
        });
        if (rx0 === Infinity) { rx0 = 0; ry0 = 0; rx1 = RW; ry1 = RH; }
      } else {
        const fromR = st.dungeon.rooms[tr.fromId], toR = st.dungeon.rooms[tr.toId];
        rx0 = Math.min(0, tr.dx); ry0 = Math.min(0, tr.dy);
        rx1 = Math.max(fromR.w, tr.dx + toR.w); ry1 = Math.max(fromR.h, tr.dy + toR.h);
      }
      const tc = calcCameraRect(tr.wx, tr.wy, viewW, availH, rx0, ry0, rx1, ry1, scale);
      st.cam.x += (tc.x - st.cam.x) * 0.2;
      st.cam.y += (tc.y - st.cam.y) * 0.2;
      st.cam.id = null; // re-evaluate clamping on the next room
    } else {
      const targetCam = calcCamera(fp ? fp.x : RW / 2, fp ? fp.y : RH / 2, viewW, availH, RW, RH, scale);
      const camKey = isHub ? 'hub' : room.id;
      if (st.cam.id !== camKey) {
        st.cam.id = camKey;
        // snap only on a true teleport (stage start / hub); a door walk keeps the camera continuous
        if (Math.hypot(targetCam.x - st.cam.x, targetCam.y - st.cam.y) > Math.max(RW, RH) * 0.75) {
          st.cam.x = targetCam.x; st.cam.y = targetCam.y;
        }
      }
      st.cam.x += (targetCam.x - st.cam.x) * 0.16;
      st.cam.y += (targetCam.y - st.cam.y) * 0.16;
    }
    const camX = st.cam.x, camY = st.cam.y;
    let sx = 0, sy = 0;
    if (st.shake > 0) {
      sx = (Math.random() - 0.5) * st.shakeMag * 2;
      sy = (Math.random() - 0.5) * st.shakeMag * 2;
    }
    const ox = viewW / 2 - camX * scale + sx * scale;
    const oy = topInset + availH / 2 - camY * scale + sy * scale;

    // Outer void: dark gradient + slow parallax depth layers
    drawVoid(ctx, camX, camY, viewW, viewH, isHub ? null : biome, st.tick, !!st.lowFx);
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // ---------- Static background (cached per room) ----------
    function roomBg(r) {
      if (!tilesImg) return null;
      const cache = getBgCache(engine);
      const key = r.id + '|' + (r.obsVersion || 0) + '|' + tileRow + '|' + (r.visited ? 'v' : 'n');
      let bg = cache.get(key);
      if (!bg) {
        bg = buildRoomBg(engine, r, tileRow, tilesImg);
        if (bg) cache.set(key, bg);
        if (cache.size > 24) cache.clear(); // keep memory bounded
      }
      return bg;
    }
    const walkRooms = []; // rooms to draw this frame: normally one, two/three during a door walk
    if (!isHub && tr && st.dungeon) {
      // مشي متصل عبر ممر: ثلاث غرف (القديمة تتلاشى، الممر كامل، الجديدة تظهر تدريجياً)
      if (tr.rooms && tr.rooms.every(function (rm) { return st.dungeon.rooms[rm.id]; })) {
        const prog = Math.min(1, tr.t / tr.dur);
        function fadeUp(a, b) { return Math.max(0, Math.min(1, (prog - a) / (b - a))); }
        tr.rooms.forEach(function (rm, i) {
          let alpha = 1;
          if (i === 0) alpha = 1 - fadeUp(0.15, 0.65);      // القديمة تختفي تدريجياً بعد الخروج
          else if (i === tr.rooms.length - 1) alpha = fadeUp(0.35, 0.85); // الجديدة تظهر من الممر
          walkRooms.push({ r: st.dungeon.rooms[rm.id], ox: rm.ox, oy: rm.oy, alpha: alpha });
        });
      } else if (st.dungeon.rooms[tr.fromId] && st.dungeon.rooms[tr.toId]) {
        walkRooms.push({ r: st.dungeon.rooms[tr.fromId], ox: 0, oy: 0 });
        walkRooms.push({ r: st.dungeon.rooms[tr.toId], ox: tr.dx, oy: tr.dy });
      }
      // the player is drawn at the walking world position (the simulation is paused during the walk)
      if (fp) { fp.x = tr.wx; fp.y = tr.wy; }
    } else if (!isHub && room) {
      walkRooms.push({ r: room, ox: 0, oy: 0 });
    }
    if (walkRooms.length > 0) {
      // خلفيات كل الغرف المرسومة (القديمة تُرسم أول الخروج وتتلاشى مع حركة اللاعب)
      walkRooms.forEach(function (wr) {
        const bg = roomBg(wr.r);
        if (bg) {
          ctx.globalAlpha = wr.alpha !== undefined ? wr.alpha : 1;
          ctx.drawImage(bg, wr.ox, wr.oy);
          ctx.globalAlpha = 1;
        }
      });

      // ---- dynamic Geometry Dash decor (decor only, never blocks): twinkling stars + equalizer bars ----
      if (!room._stars) {
        const fs = room.floor || [];
        room._stars = [];
        for (let i = 0; i < 18 && fs.length > 0; i++) {
          const f = fs[(i * 7919 + room.id * 31) % fs.length];
          room._stars.push({ x: f[0] * TILE + ((i * 37) % TILE), y: f[1] * TILE + ((i * 53) % TILE) });
        }
      }
      const nPair = (biome.neon) || ['#00f7ff', '#ffe600'];
      const leadAlpha = walkRooms[0].alpha !== undefined ? walkRooms[0].alpha : 1;
      for (let i = 0; !st.lowFx && i < room._stars.length; i++) {
        const stt = room._stars[i];
        ctx.globalAlpha = (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(st.tick * 0.09 + i * 1.7))) * leadAlpha;
        ctx.fillStyle = i % 3 === 0 ? nPair[1] : nPair[0];
        ctx.fillRect(stt.x, stt.y, 2, 2);
      }
      ctx.globalAlpha = 1;
      // equalizer (sound-wave bars) along the north wall face — pure background decoration
      const eqY = TILE - 3;
      for (let x = TILE + 6; !st.lowFx && x < RW - TILE - 6; x += 12) {
        const tx = Math.floor(x / TILE);
        if (!wallAtCached(room, tx, 0) || !floorOrDoorCached(room, tx, 1)) continue;
        const bh = 3 + 8 * (0.5 + 0.5 * Math.sin(st.tick * 0.16 + x * 0.11));
        ctx.globalAlpha = 0.55 * leadAlpha;
        ctx.fillStyle = (Math.floor(x / 12) % 2) ? nPair[0] : nPair[1];
        ctx.fillRect(x, eqY - bh, 5, bh);
      }
      ctx.globalAlpha = 1;
    }

    if (walkRooms.length > 1) {
      const bg2 = roomBg(walkRooms[1].r);
      if (bg2) ctx.drawImage(bg2, walkRooms[1].ox, walkRooms[1].oy);
    }

    const cMid2 = cMid, rMid2 = rMid;

    // ---------- Hub ----------
    if (isHub) {
      ctx.fillStyle = 'rgba(184, 52, 62, 0.42)';
      ctx.fillRect(260, 170, 280, 190);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 4;
      ctx.strokeRect(264, 174, 272, 182);

      // Upgradable home decorations
      const home = (root.DL && root.DL.SKSave) ? root.DL.SKSave.data.homeUpgrades : null;
      if (home) {
        if (home.banner) {
          for (const bx of [70, 690]) {
            ctx.fillStyle = '#8a2b3c';
            ctx.fillRect(bx, 180, 34, 90);
            ctx.fillStyle = '#ffd54f';
            ctx.fillRect(bx + 4, 190, 26, 6);
            ctx.fillRect(bx + 4, 202, 26, 6);
            ctx.fillStyle = '#5b1a28';
            ctx.fillRect(bx, 180, 34, 8);
          }
        }
        if (home.trophy) {
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.beginPath(); ctx.ellipse(400, 470, 26, 8, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffd54f';
          ctx.fillRect(388, 438, 24, 20);
          ctx.fillRect(394, 458, 12, 8);
          ctx.fillRect(384, 466, 32, 5);
          ctx.fillStyle = '#fff59d';
          ctx.fillRect(388, 438, 8, 20);
        }
        if (home.fountain) {
          const fp = 1 + Math.sin(st.tick * 0.08) * 0.06;
          ctx.fillStyle = 'rgba(79, 195, 247, 0.35)';
          ctx.beginPath(); ctx.arc(690, 452, 26 * fp, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#5a6270';
          ctx.fillRect(678, 448, 24, 10);
          ctx.fillStyle = '#b3ecff';
          ctx.fillRect(686, 436, 8, 12);
        }
      }

      const pulse = 1 + Math.sin(st.tick * 0.12) * 0.08;
      ctx.save();
      ctx.translate(engine.ROOM_W / 2, 108);
      ctx.fillStyle = 'rgba(92, 225, 255, 0.25)';
      ctx.beginPath(); ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#29b6f6';
      ctx.beginPath(); ctx.arc(0, 0, 28 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e1f5fe';
      ctx.beginPath(); ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffd54f';
      ctx.font = uiFont(14, lang);
      ctx.textAlign = 'center';
      ctx.fillText(lang === 'ar' ? 'بوابة الدنجن' : 'DUNGEON PORTAL', engine.ROOM_W / 2, 64);

      engine.hubNPCs.forEach(function (n) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(n.x, n.y + 18, 22, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        const nm = Art && Art.sprite('npc_' + n.id);
        if (heroImg && nm) {
          const fr = nm.frames[Math.floor(st.tick / 18) % nm.frames.length];
          ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], n.x - 24, n.y - 28, 48, 48);
        } else {
          ctx.fillStyle = n.color;
          ctx.fillRect(n.x - 14, n.y - 14, 28, 28);
        }
        ctx.fillStyle = '#fff59d';
        ctx.font = uiFont(12, lang);
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? n.nameAr : n.name, n.x, n.y + 34);
      });
    }

    // ---------- Dungeon dynamic layer (per room, so two rooms can be drawn during a door walk) ----------
    function drawRoomDynamic(r, offX, offY) {
      ctx.save();
      ctx.translate(offX, offY);
      // Animated doors (all four sides): locked bars pulse red, open glows teal
      const doorPulse = 1 + Math.sin(st.tick * 0.18) * 0.12;
      function drawDoorArch(px, py, horiz) {
        // stone arch pillars flanking the doorway (Soul-Knight style frame)
        ctx.fillStyle = '#3a4152';
        if (horiz) {
          ctx.fillRect(px - 5, py, 5, TILE);
          ctx.fillRect(px + TILE, py, 5, TILE);
          ctx.fillStyle = '#525c72';
          ctx.fillRect(px - 5, py, 5, 4); ctx.fillRect(px + TILE, py, 5, 4);
          ctx.fillRect(px - 5, py, 2, TILE); ctx.fillRect(px + TILE, py, 2, TILE);
        } else {
          ctx.fillRect(px, py - 5, TILE, 5);
          ctx.fillRect(px, py + TILE, TILE, 5);
          ctx.fillStyle = '#525c72';
          ctx.fillRect(px, py - 5, 4, 5); ctx.fillRect(px, py + TILE, 4, 5);
          ctx.fillRect(px, py - 5, TILE, 2); ctx.fillRect(px, py + TILE, TILE, 2);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        if (horiz) { ctx.fillRect(px - 5, py + TILE - 2, 5, 2); ctx.fillRect(px + TILE, py + TILE - 2, 5, 2); }
        else { ctx.fillRect(px + TILE - 2, py - 5, 2, 5); ctx.fillRect(px + TILE - 2, py + TILE, 2, 5); }
      }
      function drawDoor(px, py, isNorthFace) {
        if (r.locked) {
          if (isNorthFace) {
            drawTile(ctx, tilesImg, tileRow, 8, px, py, TILE);
          } else {
            drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE);
            ctx.fillStyle = 'rgba(26, 20, 32, 0.85)';
            ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
            ctx.fillStyle = '#c23b4e';
            for (let i = 0; i < 3; i++) ctx.fillRect(px + 10 + i * 8, py + 8, 3, TILE - 16);
          }
        } else {
          if (isNorthFace) {
            drawTile(ctx, tilesImg, tileRow, 9, px, py, TILE);
          } else {
            drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE);
            ctx.fillStyle = 'rgba(14, 17, 32, 0.9)';
            ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
            ctx.fillStyle = 'rgba(46, 160, 168, ' + (0.4 * doorPulse) + ')';
            ctx.fillRect(px + 8, py + 8, TILE - 16, TILE - 16);
          }
        }
      }
      /* باب يُعرض فقط عند ارتباطه بغرفة مجاورة فعلياً (قاعدة: الباب غير المرتبط يُخفى) */
      function doorLinked(dirName) {
        return r.doors[dirName] && r.neighbors[dirName] !== undefined && !isSecretCracked(room, dirName);
      }
      /* الأبواب تُرسم على فتحاتها الفعلية (doorTiles من المولّد: بلاطتان متجاورتان في منتصف الجدار)
         وليس في منتصف الواجهة — لا باب داخل جدار أو زاوية */
      function drawDoorSet(dirName) {
        const tiles = r.doorTiles[dirName] || [];
        if (tiles.length === 0) return;
        const horiz = dirName === 'N' || dirName === 'S';
        const isNorthFace = dirName === 'N';
        const minT = Math.min.apply(null, tiles.map(function (t) { return horiz ? t[0] : t[1]; }));
        const maxT = Math.max.apply(null, tiles.map(function (t) { return horiz ? t[0] : t[1]; }));
        if (horiz) {
          drawDoorArch(minT * TILE, tiles[0][1] * TILE, true);
          for (let i = minT; i <= maxT; i++) drawDoor(i * TILE, tiles[0][1] * TILE, isNorthFace);
        } else {
          drawDoorArch(tiles[0][0] * TILE, minT * TILE, false);
          for (let i = minT; i <= maxT; i++) drawDoor(tiles[0][0] * TILE, i * TILE, false);
        }
      }
      if (doorLinked('N')) drawDoorSet('N');
      if (doorLinked('S')) drawDoorSet('S');
      if (doorLinked('W')) drawDoorSet('W');
      if (doorLinked('E')) drawDoorSet('E');
      // double glowing borders around every opening (cyan outer + yellow inner)
      (function () {
        const pair = ((root.DL.SKData && root.DL.SKData.getBiome(engine.state.biomeIdx)) || {}).neon || ['#00f7ff', '#ffe600'];
        ['N', 'S', 'W', 'E'].forEach(function (dirName) {
          if (!doorLinked(dirName)) return;
          const tiles = r.doorTiles[dirName] || [];
          if (!tiles.length) return;
          const horiz = dirName === 'N' || dirName === 'S';
          const minT = Math.min.apply(null, tiles.map(function (t) { return horiz ? t[0] : t[1]; }));
          const maxT = Math.max.apply(null, tiles.map(function (t) { return horiz ? t[0] : t[1]; }));
          let x, y, w, h;
          if (horiz) { x = minT * TILE; y = tiles[0][1] * TILE; w = (maxT - minT + 1) * TILE; h = TILE; }
          else { x = tiles[0][0] * TILE; y = minT * TILE; w = TILE; h = (maxT - minT + 1) * TILE; }
          neonRect(ctx, x - 6, y - 6, w + 12, h + 12, pair[0], 2);
          neonRect(ctx, x - 2, y - 2, w + 4, h + 4, pair[1], 1.5);
        });
      })();

      function isSecretCracked(r, dirName) {
        const nid = r.neighbors[dirName];
        if (nid === undefined) return false;
        const nb = engine.state.dungeon.rooms[nid];
        return nb && nb.type === 'secret' && !nb.visited;
      }

      // Floor traps (animated spikes / bubbling pools)
      r.traps.forEach(function (t) {
        const px = t.tx * TILE;
        const py = t.ty * TILE;
        let col = 4;
        if (t.kind === 'spike') col = t.phase < 60 ? 3 : 2;
        else if (t.kind === 'lava') col = 5;
        else col = 4;
        drawTile(ctx, tilesImg, 4, col, px, py, TILE);
        if (t.kind === 'poison' && st.tick % 30 < 3) {
          ctx.fillStyle = 'rgba(200, 247, 160, 0.5)';
          ctx.beginPath(); ctx.arc(px + TILE / 2 + (t.tx % 3) * 4 - 4, py + TILE / 2, 3, 0, Math.PI * 2); ctx.fill();
        }
      });

      // Statue
      if (r.statue) {
        const s = r.statue;
        ctx.globalAlpha = s.used ? 0.45 : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(s.x, s.y + 6, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
        drawTile(ctx, tilesImg, 4, PROP_COL.statue, s.x - 20, s.y - 34, TILE);
        ctx.globalAlpha = 1;
        if (!s.used) {
          ctx.fillStyle = '#c06eff';
          ctx.font = uiFont(11, lang);
          ctx.textAlign = 'center';
          ctx.fillText(lang === 'ar' ? 'تمثال القدرة · 30◈' : 'ABILITY STATUE · 30◈', s.x, s.y - 40);
        }
      }

      // Fountain
      if (r.fountain) {
        const f = r.fountain;
        ctx.globalAlpha = f.used ? 0.5 : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(f.x, f.y + 6, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
        drawTile(ctx, tilesImg, 4, PROP_COL.fountain, f.x - 20, f.y - 30, TILE);
        ctx.globalAlpha = 1;
        if (!f.used) {
          ctx.fillStyle = '#4fc3f7';
          ctx.font = uiFont(11, lang);
          ctx.textAlign = 'center';
          ctx.fillText(lang === 'ar' ? 'نافورة الشفاء' : 'HEALING FOUNTAIN', f.x, f.y - 38);
        }
      }

      // Next Stage portal: independent 2×2 energy pad at its generated clear position
      const pp = r.portalPos || { x: r.w / 2, y: r.type === 'boss' ? r.h / 2 : 110 };
      const portalLbl = r.type === 'boss'
        ? (lang === 'ar' ? 'العالم التالي' : 'NEXT WORLD')
        : (lang === 'ar' ? 'المرحلة التالية' : 'NEXT STAGE');
      if (r.type === 'portal' && r.gate && !r.portalActive) {
        // gated pad: dim frame + bars until every combat room is cleared
        drawNeonPortalPad(ctx, pp.x, pp.y, TILE, st.tick, 0.35);
        ctx.fillStyle = 'rgba(90, 110, 130, 0.9)';
        const bx = pp.x - 30;
        for (let i = 0; i < 4; i++) ctx.fillRect(bx + i * 18, pp.y - 32, 8, 66);
        ctx.fillStyle = 'rgba(40, 52, 66, 1)';
        ctx.fillRect(bx - 6, pp.y - 36, 72, 8);
        ctx.fillRect(bx - 6, pp.y + 26, 72, 8);
        ctx.fillStyle = '#ff8a80';
        ctx.font = uiFont(12, lang);
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? 'امسح كل الغرف!' : 'CLEAR ALL ROOMS!', pp.x, pp.y + 58);
      }
      if (r.portalActive) {
        drawNeonPortalPad(ctx, pp.x, pp.y, TILE, st.tick, 1);
        ctx.fillStyle = '#ffe082';
        ctx.font = uiFont(13, lang);
        ctx.textAlign = 'center';
        ctx.fillText(portalLbl, pp.x, pp.y - TILE * 1.45);
      }

      // Chests (with open animation)
      r.chests.forEach(function (c) {
        const meta = Art && Art.sprite('chest_' + c.tier);
        if (c.openT > 0) c.openT--;
        const lift = c.openT > 0 ? (c.openT / 20) * 8 : 0;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(c.x, c.y + 16, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
        if (itemImg && meta) {
          const fr = c.opened ? meta.open : meta.closed;
          ctx.drawImage(itemImg, fr[0], fr[1], fr[2], fr[3], c.x - 22, c.y - 22 - lift, 44, 44);
          if (c.openT > 0 && c.openT % 3 === 0) {
            ctx.fillStyle = '#ffd54f';
            ctx.fillRect(c.x + (Math.random() - 0.5) * 30, c.y - 26 - lift, 4, 4);
          }
        } else {
          ctx.fillStyle = c.opened ? '#6b4e2e' : '#ffd54f';
          ctx.fillRect(c.x - 16, c.y - 12, 32, 24);
        }
        // mimic twitch
        if (c.mimic && !c.mimicRevealed && st.tick % 90 < 4) {
          ctx.fillStyle = 'rgba(255, 82, 82, 0.5)';
          ctx.fillRect(c.x - 22, c.y - 24, 44, 3);
        }
      });

      // Shop items
      r.shopItems.forEach(function (sItem) {
        if (sItem.bought) return;
        ctx.fillStyle = 'rgba(255, 213, 79, 0.14)';
        ctx.fillRect(sItem.x - 30, sItem.y - 30, 60, 56);
        ctx.strokeStyle = 'rgba(255, 213, 79, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(sItem.x - 30, sItem.y - 30, 60, 56);
        let iconMeta = null;
        if (sItem.kind === 'weapon') iconMeta = Art && Art.sprite('wpn_' + Data.getWeapon(sItem.weaponId).sprite);
        else if (sItem.kind === 'heal') iconMeta = Art && Art.sprite('pickup_heart');
        else if (sItem.kind === 'energy') iconMeta = Art && Art.sprite('pickup_energy');
        if (itemImg && iconMeta) {
          if (sItem.kind === 'weapon' && wpnImg) {
            ctx.drawImage(wpnImg, iconMeta.frame[0], iconMeta.frame[1], iconMeta.frame[2], iconMeta.frame[3], sItem.x - 24, sItem.y - 20, 48, 32);
          } else {
            ctx.drawImage(itemImg, iconMeta.frame[0], iconMeta.frame[1], 16, 16, sItem.x - 16, sItem.y - 20, 32, 32);
          }
        }
        ctx.fillStyle = '#ffd54f';
        ctx.font = uiFont(11, lang);
        ctx.textAlign = 'center';
        ctx.fillText(sItem.price + ' ◈', sItem.x, sItem.y + 22);
      });

      // Ground weapon loot
      st.groundLoot.forEach(function (g) {
        const w = Data.getWeapon(g.weaponId);
        const rar = Data.RARITIES[w.rarity] || Data.RARITIES.common;
        const meta = Art && Art.sprite('wpn_' + w.sprite);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.ellipse(g.x, g.y + 12, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
        if (wpnImg && meta) {
          ctx.drawImage(wpnImg, meta.frame[0], meta.frame[1], meta.frame[2], meta.frame[3], g.x - 20, g.y - 14, 40, 26);
        }
        ctx.fillStyle = rar.color;
        ctx.font = uiFont(11, lang);
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? w.nameAr : w.name, g.x, g.y - 18);
      });

      // Wave spawn warnings
      r.spawnQueue.forEach(function (s) {
        if (s.timer <= 0) return;
        const bob = Math.sin(st.tick * 0.3) * 3;
        const blink = Math.floor(st.tick / 4) % 2 === 0;
        ctx.fillStyle = 'rgba(255, 61, 90, 0.18)';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 20 + Math.sin(st.tick * 0.2) * 3, 0, Math.PI * 2);
        ctx.fill();
        if (blink) {
          ctx.fillStyle = '#ff3d5a';
          ctx.font = uiFont(22, lang);
          ctx.textAlign = 'center';
          ctx.fillText('!', s.x, s.y - 14 + bob);
        }
      });

      // نار أرضية (fireJet): مطفأة/تحذير/اشتعال بإيقاع واضح
      (r.traps || []).forEach(function (t) {
        if (t.kind !== 'fireJet') return;
        const px = t.tx * TILE, py = t.ty * TILE;
        if (t.firing) {
          ctx.fillStyle = 'rgba(255, 112, 40, 0.55)';
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = 'rgba(255, 200, 80, 0.5)';
          ctx.fillRect(px + 8, py + 8, TILE - 16, TILE - 16);
        } else if (t.warn) {
          ctx.fillStyle = 'rgba(255, 145, 0, ' + (0.15 + 0.12 * Math.sin(st.tick * 0.4)) + ')';
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        } else {
          ctx.fillStyle = 'rgba(40, 30, 24, 0.45)';
          ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
        }
      });

      // 1-second pulsing warning (sin timer) right before a tile trap fires
      r.traps.forEach(function (t) {
        if (t.tx === undefined) return;
        const warn = (t.kind === 'spike' && t.phase >= 88 && t.phase < 120) ||
                     (t.kind === 'poison' && t.phase >= 88 && t.phase < 120) ||
                     (t.kind === 'lava' && t.phase >= 88 && t.phase < 120);
        if (!warn) return;
        const k = 0.5 + 0.5 * Math.sin(st.tick * 0.21); // 1s period
        ctx.strokeStyle = 'rgba(255, 61, 90, ' + (0.35 + 0.55 * k) + ')';
        ctx.lineWidth = 2 + 2 * k;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(t.tx * TILE + 3, t.ty * TILE + 3, TILE - 6, TILE - 6);
        ctx.setLineDash([]);
      });
      // crates: subtle rhythmic pulse (they may hide loot)
      r.obstacles.forEach(function (o) {
        if (o.kind !== 'crate' || o.alive === false) return;
        const k = 0.5 + 0.5 * Math.sin(st.tick * 0.12 + o.tx);
        ctx.strokeStyle = 'rgba(255, 213, 79, ' + (0.15 + 0.3 * k) + ')';
        ctx.lineWidth = 2;
        ctx.strokeRect(o.tx * TILE + 2, o.ty * TILE + 2, TILE - 4, TILE - 4);
      });
      // Trap visuals
      if (!r.trapsDisabled) {
        r.traps.forEach(function (t) {
          if (t.kind === 'saw') {
            const cy = t.vertical ? t.y : t.ty * TILE + TILE / 2;
            const cx = t.vertical ? t.tx * TILE + TILE / 2 : t.x;
            ctx.strokeStyle = 'rgba(90, 90, 100, 0.7)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            if (t.vertical) { ctx.moveTo(cx, t.y1); ctx.lineTo(cx, t.y2); }
            else { ctx.moveTo(t.x1, cy); ctx.lineTo(t.x2, cy); }
            ctx.stroke();
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(st.tick * 0.2);
            ctx.fillStyle = '#b0bec5';
            for (let i = 0; i < 8; i++) {
              ctx.rotate(Math.PI / 4);
              ctx.fillRect(-2, -t.r - 3, 4, 6);
            }
            ctx.beginPath(); ctx.arc(0, 0, t.r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#78909c';
            ctx.beginPath(); ctx.arc(0, 0, t.r * 0.5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          } else if (t.kind === 'arrowWall') {
            const vert = !!t.vertical;
            const warn = t.phase < 60;
            if (warn) {
              ctx.save();
              ctx.globalAlpha = 0.25 + 0.2 * Math.sin(st.tick * 0.3);
              ctx.fillStyle = '#ff3d5a';
              if (vert) {
                const fx = t.tx * TILE + TILE / 2;
                ctx.fillRect(fx - 3, TILE, 6, r.h - TILE * 2);
              } else {
                const fy = t.ty * TILE + TILE / 2;
                ctx.fillRect(TILE, fy - 3, r.w - TILE * 2, 6);
              }
              ctx.restore();
            }
          } else if (t.kind === 'fireStatue') {
            const sx2 = t.tx * TILE + TILE / 2;
            const sy2 = t.ty * TILE + TILE / 2;
            const firing = t.phase >= 50 && t.phase <= 89;
            const warning = t.phase >= 20 && t.phase < 50;
            if (warning || firing) {
              ctx.fillStyle = firing ? 'rgba(255, 145, 0, 0.6)' : 'rgba(255, 145, 0, 0.25)';
              ctx.beginPath(); ctx.arc(sx2, sy2 - 8, firing ? 12 : 7, 0, Math.PI * 2); ctx.fill();
            }
          } else if (t.kind === 'plate') {
            const px = t.tx * TILE, py = t.ty * TILE;
            const armed = t.charge > 0;
            ctx.fillStyle = armed ? (Math.floor(st.tick / 4) % 2 === 0 ? '#c06eff' : '#7a3fa8') : '#565e70';
            ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
            ctx.strokeStyle = armed ? '#ffd54f' : '#8a99ad';
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 6, py + 6, TILE - 12, TILE - 12);
            ctx.fillStyle = armed ? '#ffffff' : '#9fb0c8';
            ctx.font = 'bold 14px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('⇄', px + TILE / 2, py + TILE / 2 + 5);
          } else if (t.kind === 'laser') {
            if (t.warn) {
              ctx.save();
              ctx.globalAlpha = 0.35 + 0.25 * Math.sin(st.tick * 0.35);
              ctx.strokeStyle = '#ff3d5a';
              ctx.lineWidth = 2;
              ctx.setLineDash([6, 6]);
              ctx.beginPath();
              if (t.horizontal) { ctx.moveTo(t.x1, t.y); ctx.lineTo(t.x2, t.y); }
              else { ctx.moveTo(t.x, t.y1); ctx.lineTo(t.x, t.y2); }
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }
            if (t.firing) {
              ctx.save();
              ctx.strokeStyle = '#ff1744';
              ctx.lineWidth = 4;
              ctx.shadowColor = '#ff1744';
              ctx.shadowBlur = 8;
              ctx.beginPath();
              if (t.horizontal) { ctx.moveTo(t.x1, t.y); ctx.lineTo(t.x2, t.y); }
              else { ctx.moveTo(t.x, t.y1); ctx.lineTo(t.x, t.y2); }
              ctx.stroke();
              ctx.restore();
            }
          } else if (t.kind === 'fallCeil') {
            const px = t.tx * TILE + TILE / 2;
            const py = t.ty * TILE + TILE / 2;
            if (t.warn) {
              const grow = (t.phase - 150) / 48;
              ctx.fillStyle = 'rgba(10, 8, 6, ' + (0.25 + grow * 0.4) + ')';
              ctx.beginPath();
              ctx.ellipse(px, py, TILE * (0.4 + grow * 0.8), TILE * (0.3 + grow * 0.6), 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ff3d5a';
              ctx.font = 'bold 16px monospace';
              ctx.textAlign = 'center';
              if (Math.floor(st.tick / 5) % 2 === 0) ctx.fillText('!', px, py - TILE * 0.6);
            }
            if (t.rubbleT > 0) {
              ctx.fillStyle = 'rgba(90, 82, 72, 0.75)';
              for (let i = 0; i < 5; i++) ctx.fillRect(px - 14 + i * 7, py - 4 + (i % 2) * 8, 5, 5);
            }
          } else if (t.kind === 'crack') {
            const px = t.tx * TILE;
            const py = t.ty * TILE;
            if (t.phase >= 120 && t.phase < 190) {
              ctx.strokeStyle = 'rgba(20, 14, 10, 0.8)';
              ctx.lineWidth = 2;
              const prog = (t.phase - 120) / 70;
              ctx.beginPath();
              ctx.moveTo(px + 8, py + 4);
              ctx.lineTo(px + 8 + prog * 6, py + 16);
              ctx.lineTo(px + 4, py + 26);
              ctx.moveTo(px + 8 + prog * 6, py + 16);
              ctx.lineTo(px + 14, py + 20);
              ctx.stroke();
            } else if (t.phase >= 190) {
              ctx.fillStyle = 'rgba(8, 6, 10, 0.9)';
              ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2, TILE * 0.42, TILE * 0.42, 0, 0, Math.PI * 2); ctx.fill();
            }
          }
        });
        // rolling boulder
        if (r.boulder) {
          const bo = r.boulder;
          ctx.fillStyle = '#8d8d95';
          ctx.beginPath(); ctx.arc(bo.x, bo.y, bo.r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#a8a8b0';
          ctx.beginPath(); ctx.arc(bo.x - bo.r * 0.25, bo.y - bo.r * 0.25, bo.r * 0.55, 0, Math.PI * 2); ctx.fill();
        }
      }

      // Floor trap button
      if (r.trapButton) {
        const bx = r.trapButton.tx * TILE;
        const by = r.trapButton.ty * TILE;
        ctx.fillStyle = r.trapButton.pressed ? '#3a5c40' : '#5c6b7a';
        ctx.beginPath(); ctx.arc(bx + TILE / 2, by + TILE / 2, TILE * 0.35, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = r.trapButton.pressed ? '#7ef08a' : '#8a99ad';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (r.trapButton.pressed) {
          ctx.fillStyle = '#7ef08a';
          ctx.font = uiFont(9, lang);
          ctx.textAlign = 'center';
          ctx.fillText('✓', bx + TILE / 2, by + TILE / 2 + 3);
        }
      }

      // Key item
      if (r.keyItem && !r.keyItem.taken) {
        const kx = r.keyItem.x;
        const ky = r.keyItem.y + Math.sin(st.tick * 0.1) * 4;
        ctx.save();
        ctx.translate(kx, ky);
        ctx.rotate(Math.sin(st.tick * 0.06) * 0.3);
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath(); ctx.arc(-4, 0, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0e1120';
        ctx.beginPath(); ctx.arc(-4, 0, 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(0, -2, 10, 4);
        ctx.fillRect(7, 0, 3, 4);
        ctx.restore();
      }

      // Torch flames (dynamic flicker)
      (r.decor || []).forEach(function (d) {
        if (d.kind !== 'torch') return;
        const px = d.tx * TILE + TILE / 2;
        const py = d.ty * TILE + 4;
        const flick = Math.sin(st.tick * 0.3 + d.tx) * 2;
        ctx.fillStyle = 'rgba(255, 145, 0, 0.22)';
        ctx.beginPath(); ctx.arc(px, py + flick, 5 + flick, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(px - 2, py - 2 + flick, 4, 5);
      });
      ctx.restore();
    }
    walkRooms.forEach(function (wr) {
      ctx.globalAlpha = wr.alpha !== undefined ? wr.alpha : 1;
      drawRoomDynamic(wr.r, wr.ox, wr.oy);
      ctx.globalAlpha = 1;
    });

    // Hazards: red ground telegraphs (warning circle → effect). drop = a rock/bomb falls onto the circle
    st.hazards.forEach(function (h) {
      const warning = h.timer > 0;
      const pulseA = 0.18 + 0.12 * Math.sin(st.tick * 0.35);
      if (warning) {
        ctx.fillStyle = h.silent ? 'rgba(255, 82, 82, ' + (pulseA * 0.6) + ')' : 'rgba(255, 82, 82, ' + pulseA + ')';
        ctx.strokeStyle = h.color;
        ctx.lineWidth = h.silent ? 2 : 3;
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // shrinking inner ring shows time left
        const k = Math.max(0, Math.min(1, h.timer / (h.life - 1 || 1)));
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r * k, 0, Math.PI * 2); ctx.stroke();
        if (h.drop && !h.silent) {
          // falling rock: descends as the timer runs out
          const fall = (h.timer / (h.life - 1 || 1));
          ctx.fillStyle = '#6d7482';
          const ry = h.y - 90 * fall;
          ctx.fillRect(h.x - 10, ry - 10, 20, 20);
          ctx.fillStyle = '#9aa3b2';
          ctx.fillRect(h.x - 7, ry - 7, 8, 8);
        }
        return;
      }
      ctx.fillStyle = 'rgba(255, 100, 30, 0.55)';
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });

    // Shockwave rings (jump slam): expanding ring of rock shards — dodge with Shadow Dash
    (st.rings || []).forEach(function (rg) {
      const k = rg.r / rg.maxR;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = rg.color || '#ff9100';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c9b38c';
      for (let i = 0; i < 10; i++) {
        const a = i * (Math.PI * 2 / 10) + rg.r * 0.01;
        ctx.fillRect(rg.x + Math.cos(a) * rg.r - 3, rg.y + Math.sin(a) * rg.r - 3, 6, 6);
      }
      ctx.globalAlpha = 1;
    });

    // Lobbed bombs (Barrel Bomber): arc flight, then a red warning circle with a 1.5s fuse
    (st.bombs || []).forEach(function (b) {
      if (b.fly > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(b.x, b.ty, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8a5230'; ctx.fillRect(b.x - 7, b.y - 8, 14, 16);
        ctx.fillStyle = '#4a4f5e'; ctx.fillRect(b.x - 7, b.y - 4, 14, 2); ctx.fillRect(b.x - 7, b.y + 3, 14, 2);
        return;
      }
      const k = b.fuse / 45;
      ctx.fillStyle = 'rgba(255, 82, 82, ' + (0.18 + 0.12 * Math.sin(st.tick * 0.5)) + ')';
      ctx.strokeStyle = '#ff3d5a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * k, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#8a5230'; ctx.fillRect(b.x - 10, b.y - 12, 20, 22);
      ctx.fillStyle = '#4a4f5e'; ctx.fillRect(b.x - 10, b.y - 6, 20, 3); ctx.fillRect(b.x - 10, b.y + 3, 20, 3);
      ctx.fillStyle = (Math.floor(st.tick / (b.fuse < 15 ? 2 : 5)) % 2 === 0) ? '#ffea00' : '#ff5252';
      ctx.fillRect(b.x - 2, b.y - 16, 4, 4);
    });

    // Orbs (bright loot with a soft glow so pickups pop)
    st.orbs.forEach(function (o) {
      const bob = Math.sin(st.tick * 0.18 + o.x) * 3;
      const glowColor = o.kind === 'gem' ? 'rgba(46, 230, 214, 0.16)' : o.kind === 'coin' ? 'rgba(255, 213, 79, 0.16)' : o.kind === 'energy' ? 'rgba(62, 200, 255, 0.14)' : 'rgba(255, 66, 94, 0.14)';
      ctx.fillStyle = glowColor;
      ctx.beginPath(); ctx.arc(o.x, o.y + bob, 13, 0, Math.PI * 2); ctx.fill();
      if (o.kind === 'gem') {
        ctx.save();
        ctx.translate(o.x, o.y + bob);
        ctx.rotate(Math.sin(st.tick * 0.06 + o.x) * 0.25);
        ctx.fillStyle = '#2ee6d6';
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(7, 0); ctx.lineTo(0, 9); ctx.lineTo(-7, 0);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#b2fff4';
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(7, 0); ctx.lineTo(0, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        return;
      }
      const key = o.kind === 'coin' ? 'pickup_coin' : o.kind === 'energy' ? 'pickup_energy' : 'pickup_heart';
      const meta = Art && Art.sprite(key);
      if (itemImg && meta) {
        ctx.drawImage(itemImg, meta.frame[0], meta.frame[1], meta.frame[2], meta.frame[3], o.x - 10, o.y - 10 + bob, 20, 20);
      } else {
        ctx.fillStyle = o.kind === 'coin' ? '#ffd54f' : o.kind === 'energy' ? '#3ec8ff' : '#ff425e';
        ctx.beginPath(); ctx.arc(o.x, o.y + bob, 6, 0, Math.PI * 2); ctx.fill();
      }
    });

    // Afterimages
    st.afterimages.forEach(function (a) {
      ctx.globalAlpha = a.life / 16;
      const hm = Art && Art.sprite('hero_' + a.heroId + (a.skinId ? '_' + a.skinId : ''));
      if (heroImg && hm) {
        const fr = hm.frames[0];
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], a.x - 24, a.y - 28, 48, 48);
      }
      ctx.globalAlpha = 1;
    });

    // Pet & turrets & minions
    if (st.pet) {
      const pm = Art && Art.sprite(st.pet.skinKey || ('pet_' + st.pet.id));
      if (heroImg && pm) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(st.pet.x, st.pet.y + 10, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
        const fr = pm.frames[Math.floor(st.pet.anim) % pm.frames.length];
        ctx.shadowColor = '#ffe082'; ctx.shadowBlur = 5;
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], st.pet.x - 16, st.pet.y - 16, 32, 32);
        ctx.shadowBlur = 0;
      }
    }
    st.turrets.forEach(function (t) {
      const tm = Art && Art.sprite('turret');
      if (heroImg && tm) {
        const fr = tm.frames[t.atkCd < 4 ? 1 : 0];
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], t.x - 20, t.y - 22, 40, 40);
      }
    });
    st.minions.forEach(function (m) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(m.x, m.y + 12, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ce93d8';
      ctx.fillRect(m.x - 8, m.y - 14, 16, 22);
      ctx.fillStyle = '#fff';
      ctx.fillRect(m.x - 5, m.y - 10, 4, 4);
      ctx.fillRect(m.x + 2, m.y - 10, 4, 4);
      ctx.fillStyle = '#4a3a66';
      ctx.fillRect(m.x - 10, m.y - 16, 20, 5);
    });

    // Dying enemies (death animation: fade + tip over)
    (st.dying || []).forEach(function (d) {
      const em = Art && Art.sprite('enemy_' + (d.sprite || d.type));
      const prog = 1 - d.timer / d.dur;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.translate(d.x, d.y);
      ctx.rotate(prog * 1.2);
      const sz = 44 * (1 - prog * 0.4);
      if (enImg && em) {
        const fr = em.frames[0];
        ctx.drawImage(enImg, fr[0], fr[1], fr[2], fr[3], -sz / 2, -sz / 2, sz, sz);
      }
      ctx.restore();
    });
    ctx.globalAlpha = 1;

    // Enemies & bosses
    function sz0(e) { return e.isElite ? 58 : e.isMini ? 52 : 44; }
    let activeBoss = null;
    if (!isHub && room) {
      room.enemies.forEach(function (e) {
        if (e.isBoss) activeBoss = e;
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + (e.isBoss ? 36 : 16 * (e.isElite ? 1.3 : 1)), e.isBoss ? 38 : 16 * (e.isElite ? 1.3 : 1), e.isBoss ? 12 : 6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (e.isBoss) {
          const bm = Art && Art.sprite('boss_' + e.type);
          const bd = Data.BOSSES[e.type] || {};
          const big = bd.size === 3;                       // 3× player size for the new bosses
          const bs = big ? 144 : 96;
          if (e.hidden > 0) {
            // sunk into shadow: only a dark puddle remains
            ctx.fillStyle = 'rgba(10, 6, 24, 0.8)';
            ctx.beginPath(); ctx.ellipse(e.x, e.y + 20, 44, 16, 0, 0, Math.PI * 2); ctx.fill();
            return;
          }
          if (e.phase >= 2) {
            const auraR = (big ? 76 : 54) + Math.sin(st.tick * 0.25) * 5;
            ctx.fillStyle = e.phase >= 3 ? 'rgba(255, 23, 68, 0.30)' : 'rgba(255, 61, 90, 0.26)';
            ctx.beginPath(); ctx.arc(e.x, e.y, auraR, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = e.phase >= 3 ? '#ff1744' : '#ff3d5a'; ctx.lineWidth = 2; ctx.globalAlpha = 0.7;
            ctx.beginPath(); ctx.arc(e.x, e.y, auraR, st.tick * 0.06, st.tick * 0.06 + Math.PI * 1.5); ctx.stroke();
            ctx.globalAlpha = 1;
            // dust / flame motes
            ctx.fillStyle = '#ff9100';
            for (let i = 0; i < 6; i++) {
              const a = st.tick * 0.08 + i * 1.05;
              const rr = auraR - 8 + Math.sin(st.tick * 0.3 + i) * 6;
              ctx.fillRect(e.x + Math.cos(a) * rr - 2, e.y + Math.sin(a) * rr - 2, 4, 4);
            }
          }
          if (e.headSpin > 0) {
            // detached spinning head surrounded by a fire ring
            const ha = e.anim * 0.22;
            const hx = e.x + Math.cos(ha) * 96, hy = e.y + Math.sin(ha) * 96;
            ctx.strokeStyle = 'rgba(255, 145, 0, 0.8)'; ctx.lineWidth = 5;
            ctx.beginPath(); ctx.arc(hx, hy, 26, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#e8e4d8'; ctx.fillRect(hx - 12, hy - 12, 24, 22);
            ctx.fillStyle = '#42f5ff'; ctx.fillRect(hx - 8, hy - 6, 5, 5); ctx.fillRect(hx + 3, hy - 6, 5, 5);
            ctx.fillStyle = '#2a2028'; ctx.fillRect(hx - 6, hy + 4, 12, 3);
          }
          if (bossImg && bm) {
            const baseF = e.phase >= 2 ? 2 : 0;
            const fr = bm.frames[baseF + (Math.floor(st.tick / 12) % 2)];
            const lift = e.airT > 0 ? Math.sin((1 - e.airT / 40) * Math.PI) * 46 : 0;
            ctx.save();
            if (e.spinT > 0) { ctx.translate(e.x, e.y - 10); ctx.rotate(st.tick * 0.5); ctx.drawImage(bossImg, fr[0], fr[1], fr[2], fr[3], -bs / 2, -bs / 2, bs, bs); ctx.restore(); }
            else {
              ctx.shadowColor = e.phase >= 2 ? '#ff3d5a' : (bd.color || '#c06eff'); ctx.shadowBlur = st.lowFx ? 0 : 10; // neon rim light
              ctx.drawImage(bossImg, fr[0], fr[1], fr[2], fr[3], e.x - bs / 2, e.y - bs / 2 - 6 - lift, bs, bs);
              ctx.restore();
            }
          }
          if (e.stagger > 0) {
            // exhausted: spinning stars + opening marker
            ctx.fillStyle = '#ffe082';
            for (let i = 0; i < 4; i++) {
              const a = st.tick * 0.25 + i * (Math.PI / 2);
              ctx.fillRect(e.x + Math.cos(a) * (big ? 60 : 44) - 3, e.y - (big ? 70 : 48) + Math.sin(a) * 8 - 3, 6, 6);
            }
            ctx.fillStyle = '#7ef08a'; ctx.font = uiFont(12, lang); ctx.textAlign = 'center';
            ctx.fillText(lang === 'ar' ? 'اضرب الآن!' : 'HIT NOW!', e.x, e.y - (big ? 90 : 66));
          }
        } else {
          if (e.telegraph > 0) {
            const tcol = e.ai === 'summoner' || e.ai === 'shaman' ? '#ce93d8' : e.ai === 'lobber' ? '#ff9100' : '#ff3d5a';
            ctx.strokeStyle = tcol;
            ctx.lineWidth = 3;
            ctx.globalAlpha = 0.6 + 0.4 * Math.sin(st.tick * 0.5);
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2); ctx.stroke();
            ctx.globalAlpha = 1;
            if (e.ai === 'boar') {
              // red ground line: the exact dash path until the wall
              ctx.strokeStyle = 'rgba(255, 61, 90, ' + (0.35 + 0.3 * Math.sin(st.tick * 0.5)) + ')';
              ctx.lineWidth = 6;
              ctx.setLineDash([10, 8]);
              ctx.beginPath(); ctx.moveTo(e.x, e.y);
              ctx.lineTo(e.x + Math.cos(e.boarAng) * 360, e.y + Math.sin(e.boarAng) * 360); ctx.stroke();
              ctx.setLineDash([]);
            } else if (e.ai === 'lobber') {
              ctx.fillStyle = 'rgba(255, 145, 0, 0.12)';
              ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 16, 0, Math.PI * 2); ctx.fill();
            }
          }
          if (e.ai === 'slasher' && e.slashT > 16) {
            // wind-up: faint red arc where the club will land
            ctx.strokeStyle = 'rgba(255, 61, 90, ' + (0.25 + 0.25 * Math.sin(st.tick * 0.6)) + ')';
            ctx.lineWidth = 5;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 34, e.slashAng - 0.85, e.slashAng + 0.85); ctx.stroke();
          }
          if (e.ai === 'kiter' && e.glint > 0) {
            // arrow glint: white spark + thin aim line toward the player
            const ga = Math.atan2(p.y - e.y, p.x - e.x);
            ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + 0.5 * (e.glint < 10 ? 1 : 0)) + ')';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(ga) * 70, e.y + Math.sin(ga) * 70); ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(e.x + Math.cos(ga) * 14 - 2, e.y + Math.sin(ga) * 14 - 2, 4, 4);
          }
          if (e.stunT > 0) {
            ctx.fillStyle = '#ffe082';
            for (let i = 0; i < 3; i++) {
              const a = st.tick * 0.2 + i * (Math.PI * 2 / 3);
              ctx.fillRect(e.x + Math.cos(a) * 14 - 2, e.y - sz0(e) + Math.sin(a) * 4 - 2, 4, 4);
            }
          }
          const em = Art && Art.sprite('enemy_' + (e.sprite || e.type));
          let sz = e.isMini ? 52 : 44;
          if (e.isElite && !e.isMini) sz = 58;
          if (e.isElite) {
            // elite: purple aura + gold neon ring
            ctx.fillStyle = 'rgba(192, 110, 255, 0.22)';
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 10 + Math.sin(st.tick * 0.18) * 3, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 2; ctx.globalAlpha = 0.7;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 13, st.tick * 0.05, st.tick * 0.05 + Math.PI * 1.4); ctx.stroke();
            ctx.globalAlpha = 1;
          }
          if (e.leafShield) {
            // temporary leaf shield: green orbiting leaves + shield pips
            ctx.strokeStyle = '#7ef08a'; ctx.lineWidth = 2; ctx.globalAlpha = 0.75;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 9, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#a8ff60';
            for (let i = 0; i < 5; i++) {
              const a = -st.tick * 0.12 + i * (Math.PI * 2 / 5);
              ctx.fillRect(e.x + Math.cos(a) * (e.r + 9) - 2, e.y + Math.sin(a) * (e.r + 9) - 2, 4, 4);
            }
            ctx.globalAlpha = 1;
          }
          if (enImg && em) {
            // walk cycle when moving (4 frames), idle when still (2 frames)
            const frameIdx = e.moving ? (Math.floor(e.anim * 1.6) % 4) : (Math.floor(e.anim) % 2);
            const fr = em.frames[frameIdx];
            ctx.drawImage(enImg, fr[0], fr[1], fr[2], fr[3], e.x - sz / 2, e.y - sz / 2 - 2, sz, sz);
          } else {
            ctx.fillStyle = e.color;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
          }
          if (e.isElite) {
            ctx.fillStyle = '#ffd54f';
            const cy0 = e.y - sz / 2 - 12;
            ctx.fillRect(e.x - 8, cy0, 16, 5);
            ctx.fillRect(e.x - 8, cy0 - 4, 3, 4);
            ctx.fillRect(e.x - 2, cy0 - 5, 3, 5);
            ctx.fillRect(e.x + 5, cy0 - 4, 3, 4);
          }
          if (e.ai === 'bomber' && e.fuseTimer > 0) {
            if (Math.floor(st.tick / 3) % 2 === 0) {
              ctx.fillStyle = 'rgba(255, 61, 5, 0.45)';
              ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 6, 0, Math.PI * 2); ctx.fill();
            }
          }
          if (e.hurtFlash > 0) {
            // short white hit flash (0.1s) with a dark 1px outline so it reads on any floor
            ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(10,8,16,0.9)'; ctx.lineWidth = 1;
            ctx.stroke();
          }
          if (e.freeze > 0) {
            ctx.fillStyle = 'rgba(110, 231, 255, 0.45)';
            ctx.fillRect(e.x - 16, e.y - 16, 32, 32);
          }
          if (e.hp < e.maxHp) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(e.x - 16, e.y - sz / 2 - 8, 32, 5);
            ctx.fillStyle = e.isElite ? '#c06eff' : '#ff425e';
            ctx.fillRect(e.x - 16, e.y - sz / 2 - 8, 32 * Math.max(0, e.hp / e.maxHp), 5);
          }
        }
      });
    }

    // Auto-aim target marker
    if (st.currentTarget && !st.currentTarget.isBoss && st.currentTarget.hp > 0) {
      const t = st.currentTarget;
      const bob = Math.sin(st.tick * 0.18) * 4;
      const ty = t.y - t.r - 18 + bob;
      ctx.fillStyle = 'rgba(255, 213, 79, 0.22)';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.moveTo(t.x - 8, ty - 8);
      ctx.lineTo(t.x + 8, ty - 8);
      ctx.lineTo(t.x, ty + 2);
      ctx.closePath(); ctx.fill();
    }

    // Remote co-op players
    if (st.remotePlayers && st.remotePlayers.length > 0) {
      st.remotePlayers.forEach(function (rp) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.ellipse(rp.x, rp.y + 18, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
        const rhm = Art && Art.sprite('hero_' + (rp.heroId || 'knight'));
        if (heroImg && rhm) {
          const fr = rhm.frames[Math.floor(st.tick / 14) % 2];
          ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], rp.x - 24, rp.y - 28, 48, 48);
        }
        ctx.fillStyle = '#5ce1ff';
        ctx.font = uiFont(11, lang);
        ctx.textAlign = 'center';
        ctx.fillText(rp.name || 'ALLY', rp.x, rp.y - 30);
      });
    }

    // Player
    const p = st.player;
    if (p) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 18, 16, 6, 0, 0, Math.PI * 2); ctx.fill();

      if (p.shieldBash || p.rageTimer > 0) {
        ctx.strokeStyle = p.rageTimer > 0 ? '#ff5252' : '#4da6ff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, 24, 0, Math.PI * 2); ctx.stroke();
      }

      const hm = Art && Art.sprite('hero_' + p.heroId + (p.skinId ? '_' + p.skinId : ''));
      const moving = Math.hypot(p.vx, p.vy) > 0.35;
      const frameIdx = moving ? (2 + (Math.floor(p.anim) % 2)) : (Math.floor(st.tick / 14) % 2);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.invuln > 0 && Math.floor(st.tick / 3) % 2 === 0) ctx.globalAlpha = 0.55;
      if (p.vanishTimer > 0) ctx.globalAlpha = 0.25;
      if (p.celebrateTimer > 0) {
        ctx.rotate((44 - p.celebrateTimer) * 0.35);
        if (st.tick % 4 === 0) {
          const cp = engine.particlePool.acquire();
          cp.x = p.x + (Math.random() - 0.5) * 30;
          cp.y = p.y - 20 + (Math.random() - 0.5) * 20;
          cp.vx = (Math.random() - 0.5) * 2;
          cp.vy = -1.5;
          cp.life = 18;
          cp.maxLife = 18;
          cp.size = 4;
          cp.color = ['#ffd54f', '#ff425e', '#5ce1ff', '#7ef08a'][Math.floor(Math.random() * 4)];
        }
      }
      if (p.facing < 0) ctx.scale(-1, 1);
      if (heroImg && hm) {
        const fr = hm.frames[frameIdx];
        ctx.shadowColor = '#5ce1ff'; ctx.shadowBlur = st.lowFx ? 0 : 7; // subtle neon rim lighting (identity kept)
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], -24, -28, 48, 48);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#4da6ff';
        ctx.fillRect(-14, -18, 28, 34);
      }
      ctx.restore();

      // Accessory
      if (p.cosmetics && p.cosmetics.accessory) {
        ctx.save();
        ctx.translate(p.x, p.y - 34);
        const acc = p.cosmetics.accessory;
        if (acc === 'crown') {
          ctx.fillStyle = '#ffd54f';
          ctx.fillRect(-10, -4, 20, 5);
          ctx.fillRect(-10, -8, 4, 5);
          ctx.fillRect(-2, -9, 4, 6);
          ctx.fillRect(6, -8, 4, 5);
          ctx.fillStyle = '#ff425e';
          ctx.fillRect(-1, -3, 2, 2);
        } else if (acc === 'halo') {
          ctx.strokeStyle = '#ffe66d';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(0, -6, 10, 3.5, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (acc === 'scarf') {
          ctx.fillStyle = '#e0405f';
          ctx.fillRect(-9, 6, 18, 4);
          ctx.fillRect(-2, 9, 4, 9 + Math.sin(st.tick * 0.2) * 2);
        }
        ctx.restore();
      }

      const w = Data.getWeapon(p.weapons[p.activeSlot]);
      const wm = Art && Art.sprite('wpn_' + w.sprite);
      if (wpnImg && wm) {
        ctx.save();
        ctx.translate(p.x, p.y + 4);
        const swingOff = p.swingTimer > 0 ? ((p.swingTimer / 9) - 0.5) * 2.2 * (p.swingDir || 1) : 0;
        ctx.rotate(p.aim + swingOff);
        if (Math.cos(p.aim) < 0) ctx.scale(1, -1);
        ctx.drawImage(wpnImg, wm.frame[0], wm.frame[1], wm.frame[2], wm.frame[3], 4 - (p.recoil || 0), -12, 36, 24);
        ctx.restore();
      }
    }

    // Slash arcs
    st.slashes.forEach(function (s) {
      ctx.save();
      ctx.globalAlpha = s.life / s.maxLife;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.arc >= 6 ? 8 : 10;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.range, s.ang - s.arc / 2, s.ang + s.arc / 2);
      ctx.stroke();
      ctx.restore();
    });

    // FX
    const fxImg = Art && Art.images.sk_fx;
    if (fxImg && st.fxAnims && st.fxAnims.length > 0) {
      st.fxAnims.forEach(function (fx) {
        const meta = Art.sprite(fx.kind === 'explosion' ? 'fx_explosion' : 'fx_muzzle');
        if (!meta) return;
        const prog = 1 - (fx.life / fx.maxLife);
        const idx = Math.min(meta.frames.length - 1, Math.floor(prog * meta.frames.length));
        const fr = meta.frames[idx];
        ctx.drawImage(fxImg, fr[0], fr[1], fr[2], fr[3], fx.x - fx.size / 2, fx.y - fx.size / 2, fx.size, fx.size);
      });
    }

    // Bullets
    engine.bulletPool.active.forEach(function (b) {
      ctx.save();
      ctx.fillStyle = b.color;
      if (b.owner === 'enemy') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (b.laser) {
        const ang = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillRect(-14, -3, 28, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-12, -1.5, 24, 3);
      } else {
        ctx.globalAlpha = 0.35;
        ctx.beginPath(); ctx.arc(b.x - b.vx * 0.7, b.y - b.vy * 0.7, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + (b.crit ? 1.5 : 0), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });

    // Particles
    engine.particlePool.active.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    });
    ctx.globalAlpha = 1;

    // Floating damage numbers
    engine.textPool.active.forEach(function (t) {
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.fillStyle = '#000000';
      ctx.font = 'bold ' + Math.round(14 * t.scale) + 'px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.text, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    });
    ctx.globalAlpha = 1;

    // Dark rooms: fog of war around the player (world space)
    if (!isHub && room && room.dark) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, RW, RH);
      const grad = ctx.createRadialGradient(p ? p.x : RW / 2, p ? p.y : RH / 2, 60, p ? p.x : RW / 2, p ? p.y : RH / 2, 190);
      grad.addColorStop(0, 'rgba(4, 4, 12, 0)');
      grad.addColorStop(1, 'rgba(4, 4, 12, 0.93)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }

    // Interact prompt (follows the player, world space)
    if (st.interactTarget && p) {
      const lbl = lang === 'ar' ? st.interactTarget.labelAr : st.interactTarget.label;
      ctx.fillStyle = 'rgba(12, 16, 28, 0.85)';
      ctx.fillRect(p.x - 78, p.y - 56, 156, 22);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - 78, p.y - 56, 156, 22);
      ctx.fillStyle = '#ffd54f';
      ctx.font = uiFont(12, lang);
      ctx.textAlign = 'center';
      ctx.fillText('[E] ' + lbl, p.x, p.y - 41);
    }

    // ---------- screen-space layer ----------
    ctx.restore();

    // Kill combo HUD
    if (st.combo >= 2 && st.scene === 'dungeon') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, st.comboTimer / 60);
      ctx.fillStyle = 'rgba(12, 16, 28, 0.75)';
      ctx.fillRect(viewW / 2 - 64, 10, 128, 26);
      ctx.strokeStyle = '#ff9f43';
      ctx.lineWidth = 2;
      ctx.strokeRect(viewW / 2 - 64, 10, 128, 26);
      ctx.fillStyle = '#ff9f43';
      ctx.font = uiFont(15, lang);
      ctx.textAlign = 'center';
      ctx.fillText('COMBO ×' + st.combo, viewW / 2, 28);
      ctx.restore();
    }

    // Banner (screen space, always visible regardless of camera)
    if (st.bannerTimer > 0) {
      const alpha = Math.min(1, st.bannerTimer / 30);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(10, 13, 24, 0.72)';
      // landscape phones: drop the banner just below the HUD boxes so it never overlaps them
      const landscape = viewW > viewH * 1.15;
      const bw = Math.min(460, viewW - 20);
      const by = landscape ? Math.max(viewH * 0.24 - 34, 106) : viewH * 0.24 - 34;
      ctx.fillRect(viewW / 2 - bw / 2, by, bw, 74);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.strokeRect(viewW / 2 - bw / 2, by, bw, 74);
      ctx.fillStyle = '#ffd54f';
      ctx.font = uiFont(landscape ? 24 : 30, lang);
      ctx.textAlign = 'center';
      ctx.fillText(st.bannerText, viewW / 2, by + 32);
      if (st.bannerSub) {
        ctx.fillStyle = '#b8cfe0';
        ctx.font = uiFont(15, lang);
        ctx.fillText(st.bannerSub, viewW / 2, by + 58);
      }
      ctx.restore();
    }

    // Screen hit flash
    if (st.flash > 0) {
      ctx.fillStyle = st.flashColor;
      ctx.globalAlpha = (st.flash / 16) * 0.35;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }

    return { ox: ox, oy: oy, scale: scale, boss: activeBoss };
  }

  function drawMapContent(ctx, engine, x, y, w, h, cellHint, showIcons) {
    const d = engine.state.dungeon;
    if (!d || !d.rooms || !d.rooms[d.currentId]) return;
    const cur = d.rooms[d.currentId];
    /* center of the map area — all room positions are relative to the current room */
    const cx = x + w / 2;
    const cy = y + h / 2;
    const pulse = 0.5 + Math.sin(Date.now() / 240) * 0.5;

    /* مسافة خلية ديناميكية: أقصى امتداد للغرف المكتشفة من الغرفة الحالية يحدد الخلية
       بحيث تظهر كل الغرف دائماً داخل الإطار بتباعد متناسب وواضح (لا عقد متراكبة) */
    let maxSpan = 2;
    d.rooms.forEach(function (r) {
      if (!r.seen) return;
      maxSpan = Math.max(maxSpan, Math.abs(r.gx - cur.gx), Math.abs(r.gy - cur.gy));
    });
    const cell = Math.max(11, Math.min(cellHint || 19, Math.floor(Math.min(w, h) / (2 * maxSpan + 1.3))));
    const mainBox = Math.max(9, Math.round(cell * 0.62));   // مربع الغرفة الرئيسية
    const corrBox = Math.max(4, Math.round(cell * 0.26));   // معين الممر (أصغر بوضوح — لا تراكب)

    function roomColor(r) {
      if (r.id === cur.id) return '#ffd54f';
      if (r.cleared && (r.type === 'combat' || r.type === 'challenge')) return '#4a7c5c';
      switch (r.type) {
        case 'boss': return '#ff3d5a';
        case 'portal': return '#9c6eff';
        case 'treasure': return '#5ce1ff';
        case 'shop': return '#7ef08a';
        case 'statue': return '#c06eff';
        case 'fountain': return '#4fc3f7';
        case 'challenge': return '#ff9100';
        case 'secret': return '#42f5ff';
        case 'start': return '#ffe082';
        default: return r.visited ? '#9db0c4' : '#435061';
      }
    }

    // corridors drawn as connecting lines (draw if either end is seen)
    d.rooms.forEach(function (r) {
      if (!r.seen || r.type !== 'corridor') return;
      for (const dirName in r.neighbors) {
        const nb = d.rooms[r.neighbors[dirName]];
        if (!nb) continue;
        const x1 = cx + (r.gx - cur.gx) * cell;
        const y1 = cy + (r.gy - cur.gy) * cell;
        ctx.strokeStyle = nb.seen ? 'rgba(157, 176, 196, 0.55)' : 'rgba(157, 176, 196, 0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (nb.seen) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(cx + (nb.gx - cur.gx) * cell, cy + (nb.gy - cur.gy) * cell);
        } else {
          // half-line toward unseen room (shows exploration direction)
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + (nb.gx - r.gx) * cell * 0.4, y1 + (nb.gy - r.gy) * cell * 0.4);
        }
        ctx.stroke();
      }
    });

    // rooms
    d.rooms.forEach(function (r) {
      if (!r.seen) return;
      const rx = cx + (r.gx - cur.gx) * cell;
      const ry = cy + (r.gy - cur.gy) * cell;
      if (rx < x - cell || rx > x + w + cell || ry < y - cell || ry > y + h + cell) return;
      const isCorr = r.type === 'corridor';
      const isCur = r.id === cur.id;
      const sz = isCorr ? corrBox : mainBox;
      ctx.fillStyle = roomColor(r);
      if (isCorr) {
        // معين صغير يميز الممر عن الغرف — لا يتراكب مع مربعات الغرف
        const hs = sz / 2;
        ctx.beginPath();
        ctx.moveTo(rx, ry - hs);
        ctx.lineTo(rx + hs, ry);
        ctx.lineTo(rx, ry + hs);
        ctx.lineTo(rx - hs, ry);
        ctx.fill();
      } else {
        ctx.fillRect(rx - sz / 2, ry - sz / 2, sz, sz);
        ctx.strokeStyle = isCur
          ? 'rgba(255, 255, 255, ' + (0.5 + pulse * 0.5) + ')'
          : (r.visited ? 'rgba(255, 213, 79, 0.4)' : 'rgba(0, 0, 0, 0.5)');
        ctx.lineWidth = isCur ? 2 : 1;
        ctx.strokeRect(rx - sz / 2 - 1, ry - sz / 2 - 1, sz + 2, sz + 2);
        // غرفة مقفلة (قتال جارٍ أو تحتاج مفتاحاً): نقطة حمراء أسفل المربع
        if ((r.locked && !r.cleared) || (r.needsKey && !stateHasKey(engine))) {
          ctx.fillStyle = '#ff3d5a';
          ctx.beginPath();
          ctx.arc(rx + sz / 2, ry + sz / 2 + 3, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (showIcons && !isCorr) {
        ctx.font = 'bold ' + Math.max(8, Math.round(cell * 0.48)) + 'px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0e1120';
        let icon = '';
        if (r.type === 'treasure') icon = '$';
        else if (r.type === 'shop') icon = 'S';
        else if (r.type === 'boss') icon = '';
        else if (r.type === 'portal') icon = 'P';
        else if (r.type === 'challenge') icon = '!';
        else if (r.type === 'secret') icon = '?';
        else if (r.needsKey) icon = 'K';
        if (icon) ctx.fillText(icon, rx, ry + cell * 0.2);
        if (r.type === 'boss') {
          // skull icon for the boss room
          const k = Math.max(2, cell * 0.16);
          ctx.fillStyle = r.cleared ? '#2a1a22' : '#0e1120';
          ctx.beginPath(); ctx.arc(rx, ry - k * 0.4, k * 1.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(rx - k, ry, k * 2, k * 1.1);
          ctx.fillStyle = r.cleared ? '#4a2a36' : '#ff3d5a';
          ctx.fillRect(rx - k * 0.9, ry - k * 0.9, k * 0.7, k * 0.7);
          ctx.fillRect(rx + k * 0.2, ry - k * 0.9, k * 0.7, k * 0.7);
        }
      }
    });

    // player marker (pulsing) — always at the map center (current room)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5 + pulse * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff3d5a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5 + pulse * 1.2, 0, Math.PI * 2);
    ctx.stroke();
    return cell; // الخلية الفعلية المستخدمة (لاختبارات ومستهلكين يريدون القياس)
  }

  function stateHasKey(engine) {
    return !!(engine.state && engine.state.hasKey);
  }

  function renderMinimap(ctx, engine, x, y, w, h) {
    const d = engine.state.dungeon;
    if (!d) return;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    /* الخلية تتوسع تلقائياً مع حجم الإطار (الخريطة المكبرة تستفيد من كامل مساحتها) */
    const hint = Math.max(19, Math.floor(Math.min(w, h) / 6));
    drawMapContent(ctx, engine, x + 2, y + 2, w - 4, h - 4, hint, true);
    ctx.restore();
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { renderSK, renderMinimap, drawMapContent, calcCameraScale, calcCamera, fixedCameraScale, calcCameraRect };
  } else {
    root.DL = root.DL || {};
    root.DL.renderSK = renderSK;
    root.DL.renderMinimap = renderMinimap;
    root.DL.calcCameraScale = calcCameraScale;
    root.DL.fixedCameraScale = fixedCameraScale;
    root.DL.calcCamera = calcCamera;
  }
})(typeof window !== 'undefined' ? window : globalThis);
