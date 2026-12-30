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

    // Floor (calm: mostly base, subtle variants only)
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        const hash = (r * 31 + c * 17) % 20;
        let tileCol = 0;
        if (hash === 3) tileCol = 1;
        else if (hash === 7) tileCol = 2;
        else if (hash === 13) tileCol = 3;
        drawTile(ctx, tilesImg, tileRow, tileCol, c * TILE, r * TILE, TILE);
      }
    }

    // Soft shadow strip cast by the north wall onto the first floor row
    for (let c = 1; c < COLS - 1; c++) {
      drawTile(ctx, tilesImg, 4, 11, c * TILE, TILE, TILE);
    }

    // Walls
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const px = c * TILE;
        const py = r * TILE;
        const isEdge = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1;
        if (!isEdge) continue;
        // Doors take over their lane
        const isDoorN = room.doors.N && r === 0 && (c === cMid - 1 || c === cMid);
        const isDoorS = room.doors.S && r === ROWS - 1 && (c === cMid - 1 || c === cMid);
        const isDoorW = room.doors.W && c === 0 && (r === rMid - 1 || r === rMid);
        const isDoorE = room.doors.E && c === COLS - 1 && (r === rMid - 1 || r === rMid);
        if (isDoorN) {
          drawTile(ctx, tilesImg, tileRow, 5, px, py, TILE); // face behind animated door
        } else if (isDoorS || isDoorW || isDoorE) {
          drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE); // top surface behind opening
        } else if (r === 0) {
          drawTile(ctx, tilesImg, tileRow, 5, px, py, TILE); // north wall front face
        } else if (r === ROWS - 1) {
          drawTile(ctx, tilesImg, tileRow, 4, px, py, TILE); // south wall top
        } else {
          drawTile(ctx, tilesImg, tileRow, 10, px, py, TILE); // side wall top
        }
      }
    }

    // Side wall inner shading (a 1px dark line where walls meet the floor)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(TILE, TILE, 3, RH - TILE * 2);
    ctx.fillRect(RW - TILE - 3, TILE, 3, RH - TILE * 2);

    // Obstacle props: pillars / crates / barrels (static until broken)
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
      } else if (o.kind === 'crate') {
        drawTile(ctx, tilesImg, tileRow, 7, px, py, TILE);
      } else if (o.kind === 'barrel') {
        drawTile(ctx, tilesImg, 4, PROP_COL.barrel, px, py, TILE);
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
      if (dirName === 'N') { crackTile((cMid - 1) * TILE, 0); crackTile(cMid * TILE, 0); }
      if (dirName === 'S') { crackTile((cMid - 1) * TILE, (ROWS - 1) * TILE); crackTile(cMid * TILE, (ROWS - 1) * TILE); }
      if (dirName === 'W') { crackTile(0, (rMid - 1) * TILE); crackTile(0, rMid * TILE); }
      if (dirName === 'E') { crackTile((COLS - 1) * TILE, (rMid - 1) * TILE); crackTile((COLS - 1) * TILE, rMid * TILE); }
    }

    return cv;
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

    // ---------- Camera: close zoom with follow ----------
    let scale = Math.min(viewW / RW, viewH / RH);
    if (scale < 1.15) scale = 1.15; // keep characters big and clear
    if (scale > 2.0) scale = 2.0;
    const viewWw = viewW / scale;
    const viewHw = viewH / scale;
    const p0 = st.player;
    let camX, camY;
    if (RW <= viewWw) {
      camX = (RW - viewWw) / 2; // negative → letterbox center
    } else {
      camX = Math.max(0, Math.min(RW - viewWw, (p0 ? p0.x : RW / 2) - viewWw / 2));
    }
    if (RH <= viewHw) {
      camY = (RH - viewHw) / 2;
    } else {
      camY = Math.max(0, Math.min(RH - viewHw, (p0 ? p0.y : RH / 2) - viewHw / 2));
    }
    let sx = 0, sy = 0;
    if (st.shake > 0) {
      sx = (Math.random() - 0.5) * st.shakeMag * 2;
      sy = (Math.random() - 0.5) * st.shakeMag * 2;
    }
    const ox = (viewW - RW * scale) / 2 - camX * scale + sx * scale;
    const oy = (viewH - RH * scale) / 2 - camY * scale + sy * scale;

    ctx.fillStyle = isHub ? '#1a1626' : biome.bg;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // ---------- Static background (cached per room) ----------
    if (!isHub && tilesImg) {
      const cache = getBgCache(engine);
      const key = room.id + '|' + (room.obsVersion || 0) + '|' + tileRow + '|' + (room.visited ? 'v' : 'n');
      let bg = cache.get(key);
      if (!bg) {
        bg = buildRoomBg(engine, room, tileRow, tilesImg);
        if (bg) cache.set(key, bg);
        if (cache.size > 24) cache.clear(); // keep memory bounded
      }
      if (bg) ctx.drawImage(bg, 0, 0);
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

    // ---------- Dungeon dynamic layer ----------
    if (!isHub && room) {
      // Animated doors (all four sides): locked bars pulse red, open glows teal
      const doorPulse = 1 + Math.sin(st.tick * 0.18) * 0.12;
      function drawDoor(px, py, isNorthFace) {
        if (room.locked) {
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
      if (room.doors.N && !isSecretCracked(room, 'N')) drawDoor((cMid - 1) * TILE, 0, true), drawDoor(cMid * TILE, 0, true);
      if (room.doors.S && !isSecretCracked(room, 'S')) drawDoor((cMid - 1) * TILE, (ROWS - 1) * TILE, false), drawDoor(cMid * TILE, (ROWS - 1) * TILE, false);
      if (room.doors.W && !isSecretCracked(room, 'W')) drawDoor(0, (rMid - 1) * TILE, false), drawDoor(0, rMid * TILE, false);
      if (room.doors.E && !isSecretCracked(room, 'E')) drawDoor((COLS - 1) * TILE, (rMid - 1) * TILE, false), drawDoor((COLS - 1) * TILE, rMid * TILE, false);

      function isSecretCracked(r, dirName) {
        const nid = r.neighbors[dirName];
        if (nid === undefined) return false;
        const nb = engine.state.dungeon.rooms[nid];
        return nb && nb.type === 'secret' && !nb.visited;
      }

      // Floor traps (animated spikes / bubbling pools)
      room.traps.forEach(function (t) {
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
      if (room.statue) {
        const s = room.statue;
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
      if (room.fountain) {
        const f = room.fountain;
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

      // Gate bars over locked gated portal
      if (room.type === 'portal' && room.gate && !room.portalActive) {
        ctx.fillStyle = 'rgba(90, 110, 130, 0.9)';
        const bx = room.w / 2 - 30;
        for (let i = 0; i < 4; i++) ctx.fillRect(bx + i * 18, 78, 8, 66);
        ctx.fillStyle = 'rgba(40, 52, 66, 1)';
        ctx.fillRect(bx - 6, 74, 72, 8);
        ctx.fillRect(bx - 6, 136, 72, 8);
        ctx.fillStyle = '#ff8a80';
        ctx.font = uiFont(12, lang);
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? 'امسح كل الغرف!' : 'CLEAR ALL ROOMS!', room.w / 2, 160);
      }

      // Stage portal
      if (room.portalActive) {
        const pulse = 1 + Math.sin(st.tick * 0.14) * 0.1;
        ctx.save();
        ctx.translate(room.w / 2, 110);
        ctx.fillStyle = 'rgba(255, 213, 79, 0.28)';
        ctx.beginPath(); ctx.arc(0, 0, 42 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#9c6eff';
        ctx.beginPath(); ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, 12 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffe082';
        ctx.font = uiFont(13, lang);
        ctx.textAlign = 'center';
        const lbl = room.type === 'boss'
          ? (lang === 'ar' ? 'العالم التالي' : 'NEXT WORLD')
          : (lang === 'ar' ? 'المرحلة التالية' : 'NEXT STAGE');
        ctx.fillText(lbl, room.w / 2, 52);
      }

      // Chests
      room.chests.forEach(function (c) {
        const meta = Art && Art.sprite('chest_' + c.tier);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(c.x, c.y + 16, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
        if (itemImg && meta) {
          const fr = c.opened ? meta.open : meta.closed;
          ctx.drawImage(itemImg, fr[0], fr[1], fr[2], fr[3], c.x - 22, c.y - 22, 44, 44);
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
      room.shopItems.forEach(function (sItem) {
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
      room.spawnQueue.forEach(function (s) {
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
    }

    // Hazards
    st.hazards.forEach(function (h) {
      ctx.fillStyle = h.timer > 0 ? 'rgba(255, 82, 82, 0.25)' : 'rgba(255, 100, 30, 0.55)';
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Orbs
    st.orbs.forEach(function (o) {
      const bob = Math.sin(st.tick * 0.18 + o.x) * 3;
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
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], st.pet.x - 16, st.pet.y - 16, 32, 32);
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
          if (e.phase >= 2) {
            ctx.fillStyle = 'rgba(255, 61, 90, 0.28)';
            ctx.beginPath(); ctx.arc(e.x, e.y, 54 + Math.sin(st.tick * 0.25) * 5, 0, Math.PI * 2); ctx.fill();
          }
          if (bossImg && bm) {
            const baseF = e.phase >= 2 ? 2 : 0;
            const fr = bm.frames[baseF + (Math.floor(st.tick / 12) % 2)];
            ctx.drawImage(bossImg, fr[0], fr[1], fr[2], fr[3], e.x - 48, e.y - 50, 96, 96);
          }
        } else {
          if (e.telegraph > 0) {
            ctx.strokeStyle = e.ai === 'summoner' ? '#ce93d8' : '#ff3d5a';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2); ctx.stroke();
          }
          const em = Art && Art.sprite('enemy_' + (e.sprite || e.type));
          let sz = e.isMini ? 52 : 44;
          if (e.isElite && !e.isMini) sz = 58;
          if (e.isElite) {
            ctx.fillStyle = 'rgba(192, 110, 255, 0.22)';
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 10 + Math.sin(st.tick * 0.18) * 3, 0, Math.PI * 2); ctx.fill();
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
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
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
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], -24, -28, 48, 48);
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
      const bw = Math.min(460, viewW - 20);
      ctx.fillRect(viewW / 2 - bw / 2, viewH * 0.24 - 34, bw, 74);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.strokeRect(viewW / 2 - bw / 2, viewH * 0.24 - 34, bw, 74);
      ctx.fillStyle = '#ffd54f';
      ctx.font = uiFont(30, lang);
      ctx.textAlign = 'center';
      ctx.fillText(st.bannerText, viewW / 2, viewH * 0.24 + 4);
      if (st.bannerSub) {
        ctx.fillStyle = '#b8cfe0';
        ctx.font = uiFont(16, lang);
        ctx.fillText(st.bannerSub, viewW / 2, viewH * 0.24 + 30);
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

  function renderMinimap(ctx, engine, x, y, w, h) {
    const d = engine.state.dungeon;
    if (!d) return;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 24, 0.78)';
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    const cx = x + w / 2;
    const cy = y + h / 2;
    const cell = 14;
    const cur = d.rooms[d.currentId];

    function roomColor(r) {
      if (r.id === cur.id) return '#ffd54f';
      switch (r.type) {
        case 'boss': return '#ff3d5a';
        case 'portal': return '#9c6eff';
        case 'treasure': return '#5ce1ff';
        case 'shop': return '#7ef08a';
        case 'statue': return '#c06eff';
        case 'fountain': return '#4fc3f7';
        case 'challenge': return '#ff9100';
        case 'start': return '#ffe082';
        default: return r.visited ? '#9db0c4' : '#435061';
      }
    }

    d.rooms.forEach(function (r) {
      if (!r.seen) return;
      const rx = cx + (r.gx - cur.gx) * cell - 5;
      const ry = cy + (r.gy - cur.gy) * cell - 5;
      if (rx < x + 4 || rx > x + w - 14 || ry < y + 4 || ry > y + h - 14) return;
      ctx.fillStyle = roomColor(r);
      ctx.fillRect(rx, ry, 10, 10);
    });
    ctx.restore();
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { renderSK, renderMinimap };
  } else {
    root.DL = root.DL || {};
    root.DL.renderSK = renderSK;
    root.DL.renderMinimap = renderMinimap;
  }
})(typeof window !== 'undefined' ? window : globalThis);
