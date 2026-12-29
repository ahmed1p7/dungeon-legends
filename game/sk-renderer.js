/* Dungeon Legends — Soul Knight Crisp Pixel Art Renderer (Canvas 2D) */
(function (root) {
  'use strict';

  function drawTile(ctx, img, row, col, dx, dy, size) {
    if (!img) return;
    ctx.drawImage(img, col * 16, row * 16, 16, 16, dx, dy, size, size);
  }

  function renderSK(ctx, engine, viewW, viewH, lang) {
    const Art = root.DL.SKArt;
    const Data = root.DL.SKData;
    const st = engine.state;
    const ROOM_W = engine.ROOM_W;
    const ROOM_H = engine.ROOM_H;
    const TILE = engine.TILE;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Fit room neatly inside viewport with letterboxing
    const scale = Math.min(viewW / ROOM_W, viewH / ROOM_H);
    const ox = (viewW - ROOM_W * scale) / 2;
    const oy = (viewH - ROOM_H * scale) / 2;

    const biome = Data.getBiome(st.biomeIdx);
    ctx.fillStyle = st.scene === 'hub' ? '#1a1626' : biome.bg;
    ctx.fillRect(0, 0, viewW, viewH);

    // Camera shake
    let sx = 0, sy = 0;
    if (st.shake > 0) {
      sx = (Math.random() - 0.5) * st.shakeMag * 2;
      sy = (Math.random() - 0.5) * st.shakeMag * 2;
    }

    ctx.translate(ox + sx * scale, oy + sy * scale);
    ctx.scale(scale, scale);

    const tilesImg = Art && Art.images.sk_tiles;
    const heroImg = Art && Art.images.sk_heroes;
    const enImg = Art && Art.images.sk_enemies;
    const bossImg = Art && Art.images.sk_bosses;
    const wpnImg = Art && Art.images.sk_weapons;
    const itemImg = Art && Art.images.sk_items;

    const room = engine.currentRoom();
    const row = st.scene === 'hub' ? 3 : biome.index;

    // 1. Floor & Walls (16x16 tiles scaled to 40x40)
    for (let r = 0; r < engine.ROOM_ROWS; r++) {
      for (let c = 0; c < engine.ROOM_COLS; c++) {
        const px = c * TILE;
        const py = r * TILE;
        const isEdge = r === 0 || r === engine.ROOM_ROWS - 1 || c === 0 || c === engine.ROOM_COLS - 1;
        if (isEdge) {
          const isDoorN = room && room.doors.N && r === 0 && (c === 9 || c === 10);
          const isDoorS = room && room.doors.S && r === engine.ROOM_ROWS - 1 && (c === 9 || c === 10);
          const isDoorW = room && room.doors.W && c === 0 && (r === 6 || r === 7);
          const isDoorE = room && room.doors.E && c === engine.ROOM_COLS - 1 && (r === 6 || r === 7);
          if (isDoorN || isDoorS || isDoorW || isDoorE) {
            drawTile(ctx, tilesImg, row, room.locked ? 9 : 8, px, py, TILE);
          } else {
            drawTile(ctx, tilesImg, row, r === 0 ? 5 : 4, px, py, TILE);
          }
        } else {
          const hash = (r * 31 + c * 17) % 11;
          const tileCol = hash === 0 ? 3 : hash === 1 ? 11 : hash % 3;
          drawTile(ctx, tilesImg, row, tileCol, px, py, TILE);
        }
      }
    }

    // 2. Hub Decorations & NPCs
    if (st.scene === 'hub') {
      // Cozy center rug
      ctx.fillStyle = 'rgba(184, 52, 62, 0.42)';
      ctx.fillRect(260, 170, 280, 190);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 4;
      ctx.strokeRect(264, 174, 272, 182);

      // Glowing Dungeon Portal at top center
      const pulse = 1 + Math.sin(st.tick * 0.12) * 0.08;
      ctx.save();
      ctx.translate(ROOM_W / 2, 108);
      ctx.fillStyle = 'rgba(92, 225, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#29b6f6';
      ctx.beginPath();
      ctx.arc(0, 0, 28 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e1f5fe';
      ctx.beginPath();
      ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffd54f';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lang === 'ar' ? 'بوابة الدنجن' : 'DUNGEON PORTAL', ROOM_W / 2, 64);

      // NPC stations (real animated chibi pixel art!)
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
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? n.nameAr : n.name, n.x, n.y + 34);
      });
    }

    // 3. Dungeon Room Obstacles, Portal, Chests, Shop
    if (st.scene === 'dungeon' && room) {
      room.obstacles.forEach(function (o) {
        drawTile(ctx, tilesImg, row, o.kind === 'crate' ? 7 : 6, o.tx * TILE, o.ty * TILE, TILE);
      });

      if (room.portalActive) {
        const pulse = 1 + Math.sin(st.tick * 0.14) * 0.1;
        ctx.save();
        ctx.translate(ROOM_W / 2, 115);
        ctx.fillStyle = 'rgba(255, 213, 79, 0.28)';
        ctx.beginPath(); ctx.arc(0, 0, 42 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#9c6eff';
        ctx.beginPath(); ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, 12 * pulse, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Chests
      room.chests.forEach(function (c) {
        const meta = Art && Art.sprite('chest_' + c.tier);
        if (itemImg && meta) {
          const fr = c.opened ? meta.open : meta.closed;
          ctx.drawImage(itemImg, fr[0], fr[1], fr[2], fr[3], c.x - 22, c.y - 22, 44, 44);
        } else {
          ctx.fillStyle = c.opened ? '#6b4e2e' : '#ffd54f';
          ctx.fillRect(c.x - 16, c.y - 12, 32, 24);
        }
      });

      // Shop items
      room.shopItems.forEach(function (s) {
        if (s.bought) return;
        ctx.fillStyle = 'rgba(255, 213, 79, 0.18)';
        ctx.fillRect(s.x - 28, s.y - 24, 56, 48);
        ctx.fillStyle = '#ffd54f';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(s.name, s.x, s.y - 6);
        ctx.fillStyle = '#fff59d';
        ctx.fillText(s.price + ' ◈', s.x, s.y + 18);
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
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'ar' ? w.nameAr : w.name, g.x, g.y - 18);
      });
    }

    // 4. Hazards
    st.hazards.forEach(function (h) {
      ctx.fillStyle = h.timer > 0 ? 'rgba(255, 82, 82, 0.25)' : 'rgba(255, 100, 30, 0.55)';
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // 5. Orbs
    st.orbs.forEach(function (o) {
      const bob = Math.sin(st.tick * 0.18 + o.x) * 3;
      const key = o.kind === 'coin' ? 'pickup_coin' : o.kind === 'energy' ? 'pickup_energy' : 'pickup_heart';
      const meta = Art && Art.sprite(key);
      if (itemImg && meta) {
        ctx.drawImage(itemImg, meta.frame[0], meta.frame[1], meta.frame[2], meta.frame[3], o.x - 10, o.y - 10 + bob, 20, 20);
      } else {
        ctx.fillStyle = o.kind === 'coin' ? '#ffd54f' : o.kind === 'energy' ? '#3ec8ff' : '#ff425e';
        ctx.beginPath(); ctx.arc(o.x, o.y + bob, 6, 0, Math.PI * 2); ctx.fill();
      }
    });

    // 6. Afterimages
    st.afterimages.forEach(function (a) {
      ctx.globalAlpha = a.life / 16;
      const hm = Art && Art.sprite('hero_' + a.heroId);
      if (heroImg && hm) {
        const fr = hm.frames[0];
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], a.x - 24, a.y - 28, 48, 48);
      }
      ctx.globalAlpha = 1;
    });

    // 7. Pet & Turrets
    if (st.pet) {
      const pm = Art && Art.sprite('pet_' + st.pet.id);
      if (heroImg && pm) {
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

    // 8. Enemies & Bosses
    let activeBoss = null;
    if (st.scene === 'dungeon' && room) {
      room.enemies.forEach(function (e) {
        if (e.isBoss) activeBoss = e;
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + (e.isBoss ? 36 : 16), e.isBoss ? 38 : 16, e.isBoss ? 12 : 6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (e.isBoss) {
          const bm = Art && Art.sprite('boss_' + e.type);
          if (e.phase === 2) {
            ctx.fillStyle = 'rgba(255, 61, 90, 0.28)';
            ctx.beginPath(); ctx.arc(e.x, e.y, 54 + Math.sin(st.tick * 0.25) * 5, 0, Math.PI * 2); ctx.fill();
          }
          if (bossImg && bm) {
            const baseF = e.phase === 2 ? 2 : 0;
            const fr = bm.frames[baseF + (Math.floor(st.tick / 12) % 2)];
            ctx.drawImage(bossImg, fr[0], fr[1], fr[2], fr[3], e.x - 48, e.y - 50, 96, 96);
          }
        } else {
          if (e.telegraph > 0) {
            ctx.strokeStyle = '#ff3d5a';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2); ctx.stroke();
          }
          const em = Art && Art.sprite('enemy_' + e.type);
          const sz = e.isMini ? 28 : 44;
          if (enImg && em) {
            const fr = em.frames[Math.floor(e.anim) % em.frames.length];
            ctx.drawImage(enImg, fr[0], fr[1], fr[2], fr[3], e.x - sz / 2, e.y - sz / 2 - 2, sz, sz);
          } else {
            ctx.fillStyle = e.color;
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
          }
          if (e.hurtFlash > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
          }
          if (e.freeze > 0) {
            ctx.fillStyle = 'rgba(110, 231, 255, 0.45)';
            ctx.fillRect(e.x - 16, e.y - 16, 32, 32);
          }
          // Enemy HP bar
          if (e.hp < e.maxHp) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(e.x - 16, e.y - sz / 2 - 8, 32, 5);
            ctx.fillStyle = '#ff425e';
            ctx.fillRect(e.x - 16, e.y - sz / 2 - 8, 32 * Math.max(0, e.hp / e.maxHp), 5);
          }
        }
      });
    }

    // 8b. Remote Co-op Players (Wi-Fi LAN)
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
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(rp.name || 'ALLY', rp.x, rp.y - 30);
      });
    }

    // 9. Player Hero + Weapon in hand (with recoil & swing arc rotation!)
    const p = st.player;
    if (p) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 18, 16, 6, 0, 0, Math.PI * 2); ctx.fill();

      if (p.shieldBash || p.rageTimer > 0) {
        ctx.strokeStyle = p.rageTimer > 0 ? '#ff5252' : '#4da6ff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, 24, 0, Math.PI * 2); ctx.stroke();
      }

      const hm = Art && Art.sprite('hero_' + p.heroId);
      const moving = Math.hypot(p.vx, p.vy) > 0.35;
      const frameIdx = moving ? (2 + (Math.floor(p.anim) % 2)) : (Math.floor(st.tick / 14) % 2);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.invuln > 0 && Math.floor(st.tick / 3) % 2 === 0) ctx.globalAlpha = 0.55;
      if (p.facing < 0) ctx.scale(-1, 1);
      if (heroImg && hm) {
        const fr = hm.frames[frameIdx];
        ctx.drawImage(heroImg, fr[0], fr[1], fr[2], fr[3], -24, -28, 48, 48);
      } else {
        ctx.fillStyle = '#4da6ff';
        ctx.fillRect(-14, -18, 28, 34);
      }
      ctx.restore();

      // In-hand weapon rotated toward aim + recoil kickback + melee swing!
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

    // 10. Slash arcs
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

    // 10b. Animated Sprite FX (muzzle flash & explosions from sk_fx.png!)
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

    // 11. Bullets (pooled)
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
        // Bullet trail
        ctx.globalAlpha = 0.35;
        ctx.beginPath(); ctx.arc(b.x - b.vx * 0.7, b.y - b.vy * 0.7, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + (b.crit ? 1.5 : 0), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });

    // 12. Particles (pooled)
    engine.particlePool.active.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    });
    ctx.globalAlpha = 1;

    // 13. Floating damage numbers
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

    // 14. Screen hit flash
    if (st.flash > 0) {
      ctx.fillStyle = st.flashColor;
      ctx.globalAlpha = (st.flash / 16) * 0.35;
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
      ctx.globalAlpha = 1;
    }

    // 15. Interact prompt
    if (st.interactTarget && p) {
      const lbl = lang === 'ar' ? st.interactTarget.labelAr : st.interactTarget.label;
      ctx.fillStyle = 'rgba(12, 16, 28, 0.85)';
      ctx.fillRect(p.x - 68, p.y - 54, 136, 22);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - 68, p.y - 54, 136, 22);
      ctx.fillStyle = '#ffd54f';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('[E] ' + lbl, p.x, p.y - 39);
    }

    ctx.restore();

    // Return layout metrics for mouse-to-world conversion & boss bar state
    return { ox, oy, scale, boss: activeBoss };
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

    d.rooms.forEach(function (r) {
      if (!r.seen) return;
      const rx = cx + (r.gx - cur.gx) * cell - 5;
      const ry = cy + (r.gy - cur.gy) * cell - 5;
      if (rx < x + 4 || rx > x + w - 14 || ry < y + 4 || ry > y + h - 14) return;
      ctx.fillStyle = r.id === cur.id ? '#ffd54f'
        : r.type === 'boss' ? '#ff3d5a'
        : r.type === 'treasure' ? '#5ce1ff'
        : r.type === 'shop' ? '#7ef08a'
        : r.type === 'event' ? '#c06eff'
        : r.visited ? '#9db0c4' : '#435061';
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
