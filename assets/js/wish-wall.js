/* Wish wall: loads approved letters from the Apps Script (?action=wall) and hangs them on a pine garland.
   Desktop (≥1024px): tapping a card shows the full letter in the right panel; otherwise a random letter rotates there.
   Phones: a random letter sits above the wall; tapping a card opens the full letter in an overlay. */
(function () {
  'use strict';
  var cfg = window.XMAS_CONFIG || {};
  var OPEN_AT = Date.parse(cfg.wishWallOpenAt || '2026-12-18T00:00:00+07:00');
  var HL_FROM = Date.parse(cfg.wallHighlightFrom || '') || Infinity;   // Highlight ordering starts
  var HL_REFRESH_MS = 10 * 60 * 1000;                                   // re-check ticks while open
  var SPOT_MS = 10000;   // random letter changes every 10 s (was 8 s)
  var $ = function (id) { return document.getElementById(id); };
  var ww = $('ww'), wallEl = $('ww-wall'), stateEl = $('ww-state');

  var all = [], view = [], filter = '', query = '';
  var sel = -1;          // index in view of the tapped letter (desktop panel / mobile overlay)
  var spot = -1;         // index in view of the random letter
  var spotT = null, spotLeft = 0, spotAt = 0, hoverPause = false, pinPause = false, desk = null, geo = null, tiles = null, buildToken = 0;

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fold(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase(); }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function track(name, params) { try { window.xmasTrack && window.xmasTrack(name, params || {}); } catch (e) {} }
  function setState(html) { stateEl.innerHTML = html || ''; }
  function live(on) { document.querySelectorAll('[data-live]').forEach(function (el) { el.hidden = !on; }); }

  function names(l) {
    return '<div class="nm fr">' + esc(l.from) + '</div><div class="nm to">' + esc(l.to) +
      (l.meta ? ' <small>· ' + esc(l.meta) + '</small>' : '') + '</div>';
  }
  function squareCard(l, thumb, scroll) {
    if (scroll) // random letter on phones: same card, but the whole letter scrolls inside it
      return '<div class="lc sq live' + (thumb ? ' thumb' : '') + '">' + names(l) + '<div class="sc"><div class="in">' + esc(l.body) + '</div></div><div class="more gone">Kéo để đọc tiếp ↓</div></div>';
    return '<div class="lc sq' + (thumb ? ' thumb' : '') + '">' + names(l) + '<i class="ln"></i><div class="bd">' + esc(l.body).replace(/\s*\n\s*/g, ' ') + '</div></div>';
  }
  function fullCard(l, width) {
    return '<div class="lc full lc-fade" style="width:' + Math.round(width) + 'px">' + names(l) +
      '<div class="sc"><div class="in">' + esc(l.body) + '</div></div><div class="more gone">Kéo để đọc tiếp ↓</div></div>';
  }
  // Long names: shrink to fit one line (down to 72%), otherwise wrap to 2 lines (3+ lines → 60%).
  function fitNames(root) {
    var els = [].slice.call((root || document).querySelectorAll('.lc .nm'));
    els.forEach(function (e) { e.classList.remove('wrap'); e.style.removeProperty('--k'); });
    var ratio = els.map(function (e) { return e.clientWidth ? e.scrollWidth / e.clientWidth : 0; });
    // Two wrapped lines must fit in the ~28-unit gap between the "from" and "to" lines.
    var nf = els.map(function (e) { return parseFloat(getComputedStyle(e).getPropertyValue('--nf')) || 17; });
    els.forEach(function (e, i) {
      var r = ratio[i]; if (!(r > 1.01)) return;
      var k = 0.98 / r;
      if (k >= 0.72) e.style.setProperty('--k', k.toFixed(3));
      else { e.style.setProperty('--k', Math.min(0.72, 10.8 / nf[i]).toFixed(3)); e.classList.add('wrap'); }
    });
    els.forEach(function (e, i) {
      if (!e.classList.contains('wrap')) return;
      var lh = parseFloat(getComputedStyle(e).lineHeight) || 1;
      if (e.clientHeight > lh * 2.4) e.style.setProperty('--k', (7.4 / nf[i]).toFixed(3));
    });
  }
  function wireMore(root) {
    var sc = root.querySelector('.sc'), more = root.querySelector('.more');
    if (!sc || !more) return;
    var upd = function () { more.classList.toggle('gone', sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4); };
    sc.addEventListener('scroll', upd, { passive: true });
    requestAnimationFrame(upd);
  }

  /* ---------- opening time ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function waitForOpening() {
    var box = $('ww-locked'), t;
    var d = new Date(OPEN_AT + 7 * 3600e3);
    $('ww-open-label').textContent = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' ' + pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1);
    box.hidden = false;
    function tick() {
      var ms = OPEN_AT - Date.now();
      if (ms <= 0) { clearInterval(t); box.hidden = true; load(); return; }
      var s = Math.floor(ms / 1000);
      $('ww-cd-d').textContent = Math.floor(s / 86400);
      $('ww-cd-h').textContent = pad(Math.floor(s % 86400 / 3600));
      $('ww-cd-m').textContent = pad(Math.floor(s % 3600 / 60));
      $('ww-cd-s').textContent = pad(s % 60);
    }
    tick(); t = setInterval(tick, 1000);
  }

  /* ---------- data ---------- */
  var baseOrder = {};   // id → position in this visit's shuffle (kept across refreshes)
  function hlActive() { return Date.now() >= HL_FROM; }

  // Highlighted letters first, then everything else in the visit's random order.
  // Highlight order follows three repeating patterns at once, in priority order:
  //   Rule 1: South, South, South, North   Rule 2: ACFC, ACFC, VFBS   Rule 3: Office, Store
  // Each slot takes the remaining letter that matches the most rules (Rule 1 counts most,
  // then 2, then 3); ties keep the visit's random order. When a group runs out, the
  // closest match fills the slot, so nothing is ever skipped.
  var RULES = [
    { key: 'region', weight: 4, pattern: ['South', 'South', 'South', 'North'] },
    { key: 'house',  weight: 2, pattern: ['ACFC', 'ACFC', 'VFBS'] },
    { key: 'unit',   weight: 1, pattern: ['Office', 'Store'] }
  ];
  function arrange(list) {
    list.forEach(function (l) { l._hl = false; });
    if (!hlActive()) return list;
    var pool = list.filter(function (l) { return l.hl; }), rest = list.filter(function (l) { return !l.hl; });
    var norm = function (v) { return String(v || '').trim().toLowerCase(); };
    var out = [];
    for (var slot = 0; pool.length; slot++) {
      var best = 0, bestScore = -1;
      for (var i = 0; i < pool.length; i++) {
        var sc = 0;
        RULES.forEach(function (r) { if (norm(pool[i][r.key]) === norm(r.pattern[slot % r.pattern.length])) sc += r.weight; });
        if (sc > bestScore) { bestScore = sc; best = i; if (sc === 7) break; }
      }
      out.push(pool.splice(best, 1)[0]);
    }
    out.forEach(function (l) { l._hl = true; });
    return out.concat(rest);
  }

  function load(silent) {
    if (!cfg.appsScriptUrl) { setState('Những lá thư chưa được kết nối dữ liệu. Bạn quay lại sau nhé!'); return; }
    if (!silent) setState('Đang treo những lá thư lên dây… 🎄');
    var url = cfg.appsScriptUrl + (cfg.appsScriptUrl.indexOf('?') > -1 ? '&' : '?') + 'action=wall&t=' + Math.floor(Date.now() / 60000);
    fetch(url, { method: 'GET', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || !res.ok) throw new Error(res && res.code || 'ERROR');
        if (silent && (sel >= 0 || !$('ww-overlay').hidden)) return;           // someone is reading: next time
        var list = (res.letters || []).map(function (l) { l._k = fold(l.from + ' ' + l.to + ' ' + l.meta); return l; });
        // Fresh random order on the first load of a visit (Fisher–Yates); refreshes keep it.
        var fresh = list.filter(function (l) { return baseOrder[l.id] == null; });
        for (var i = fresh.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = fresh[i]; fresh[i] = fresh[j]; fresh[j] = t; }
        var n = Object.keys(baseOrder).length;
        fresh.forEach(function (l) { baseOrder[l.id] = n++; });
        list.sort(function (a, b) { return baseOrder[a.id] - baseOrder[b.id]; });
        var sig = function (arr) { return arr.filter(function (l) { return l._hl; }).map(function (l) { return l.id; }).join(','); };
        var before = sig(all);
        all = arrange(list);
        $('ww-count').textContent = all.length;
        if (!all.length) { setState('Những lá thư đầu tiên sắp được treo lên rồi, bạn quay lại sau nhé! 🎄'); return; }
        if (silent && sig(all) === before && view.length) return;            // nothing new to show
        setState('');
        live(true);
        var y = window.scrollY;
        applyFilter();
        if (silent) window.scrollTo(0, y);
        if (!silent) track('wish_wall_loaded', { letters: all.length });
      })
      .catch(function (err) {
        console.error(err);
        if (silent) return;
        setState('Chưa tải được những lá thư 😢<br><button type="button" class="ww-btn" id="ww-retry">Thử lại</button>');
        var b = $('ww-retry'); if (b) b.onclick = function () { load(); };
      });
  }
  // Highlight starts while the page is open → reload then, and keep picking up new ticks.
  (function () {
    var refresh = function () { setInterval(function () { if (!document.hidden) load(true); }, HL_REFRESH_MS); };
    if (HL_FROM === Infinity) return;
    var wait = HL_FROM - Date.now();
    if (wait > 0 && wait < 864e5) setTimeout(function () { load(true); refresh(); }, wait + 3000);
    else if (wait <= 0) refresh();
  })();

  function applyFilter() {
    var f = filter.split(':'), q = fold(query).trim();
    view = all.filter(function (l) {
      if (f[0] && String(l[f[0]] || '').toLowerCase() !== f[1].toLowerCase()) return false;
      return !q || l._k.indexOf(q) !== -1;
    });
    sel = -1;
    layout(true);
    if (!view.length) setState('Không tìm thấy lá thư nào phù hợp.'); else setState('');
    startSpot(true);
  }

  /* ---------- layout ---------- */
  function measure() {
    var isDesk = window.innerWidth >= 1024;
    ww.classList.toggle('desk', isDesk);
    if (isDesk) {
      // Focused letter: as tall as the screen allows.
      var h = Math.max(380, window.innerHeight - 210), w = h * 297 / 420;
      w = Math.min(w, window.innerWidth * 0.4);
      ww.style.setProperty('--pw', Math.round(w) + 'px');
      ww.dataset.cardw = w;
    }
    var W = wallEl.clientWidth;
    var m = isDesk ? 22 : 14, r = isDesk ? 34 : 22, pad = isDesk ? 10 : 6;
    var inL = m + r + pad, inR = W - m - r - pad, inner = inR - inL;
    var per = isDesk ? Math.max(2, Math.min(4, Math.floor(inner / 270))) : (inner >= 520 ? 3 : 2);
    var slot = inner / per;
    var cw = Math.floor(Math.min(slot * (isDesk ? 0.8 : 0.92), 300));
    var gy = 34, sag = isDesk ? 22 : 14, hang = 16;
    var H = Math.round(gy + sag * 0.75 + hang + cw + (isDesk ? 58 : 28));
    return { desk: isDesk, W: W, H: H, m: m, xL: m, xR: W - m, r: r, inL: inL, inR: inR, per: per, slot: slot, cw: cw,
      gy: gy, sag: sag, hang: hang, th: isDesk ? 1.15 : 0.8, S: isDesk ? 1.3 : 0.85, step: isDesk ? 42 : 34, thumb: cw < 200 };
  }
  function yOn(g, x) { var u = 2 * (x - (g.xL + g.r)) / (g.xR - g.xL - 2 * g.r) - 1; return g.gy + 0.75 * g.sag * (1 - u * u); }

  function layout(force) {
    var g = measure();
    var changed = !geo || !tiles || g.W !== geo.W || g.desk !== geo.desk || g.H !== geo.H || g.per !== geo.per;
    if (g.desk !== desk) { desk = g.desk; closeOverlay(); }
    var token = ++buildToken;
    if (changed) {
      var old = tiles;
      geo = g;
      buildTiles(g).then(function (t) {
        if (token !== buildToken) { revoke(t); return; }
        tiles = t; renderRows(); markSel(); renderPanel(); revoke(old);
      });
    } else if (force) { renderRows(); markSel(); renderPanel(); }
    else renderPanel();
  }
  function revoke(t) { if (!t) return; ['A0', 'A', 'B'].forEach(function (k) { ['base', 'odd', 'even'].forEach(function (l) { try { URL.revokeObjectURL(t[k][l]); } catch (e) {} }); }); }

  function renderRows() {
    var g = geo, html = '', rows = Math.ceil(view.length / g.per);
    var rot = rng(7);
    for (var i = 0; i < rows; i++) {
      var kind = i === 0 ? 'A0' : (i % 2 ? 'B' : 'A'), t = tiles[kind];
      html += '<div class="ww-row" style="height:' + g.H + 'px;contain-intrinsic-size:auto ' + g.H + 'px">';
      for (var c = 0; c < g.per; c++) {
        var idx = i * g.per + c; if (idx >= view.length) break;
        // B rows run right → left; keep reading order following the garland.
        var col = i % 2 ? g.per - 1 - c : c;
        var x = g.inL + g.slot * (col + 0.5), y = yOn(g, x) + g.hang, l = view[idx];
        var deg = (rot() * 4 - 2).toFixed(1);
        html += '<button type="button" class="ww-card' + (idx === sel ? ' sel' : '') + '" data-i="' + idx + '" style="left:' + (x - g.cw / 2).toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;width:' + g.cw + 'px;transform:rotate(' + deg + 'deg)" aria-label="Lá thư từ ' + esc(l.from) + ' gửi ' + esc(l.to) + '">' + squareCard(l, g.thumb) + '</button>';
        // peg grips the garland and only the striped border of the card
        html += '<i class="ww-peg" style="left:' + x.toFixed(1) + 'px;top:' + (y - (g.thumb ? 24 : 29)).toFixed(1) + 'px;height:' + (g.thumb ? 30 : 38) + 'px"></i>';
      }
      html += '<img class="g" alt="" src="' + t.base + '" width="' + g.W + '" height="' + g.H + '">' +
        '<img class="g lit odd" alt="" src="' + t.odd + '" width="' + g.W + '" height="' + g.H + '">' +
        '<img class="g lit even" alt="" src="' + t.even + '" width="' + g.W + '" height="' + g.H + '"></div>';
    }
    wallEl.innerHTML = html;
    wallEl.classList.toggle('ended', rows > 0);
    requestAnimationFrame(function () { fitNames(wallEl); });
  }

  /* ---------- garland tiles (drawn once per width; rows reuse them) ---------- */
  function tilePath(kind, g) {
    var y = g.gy, a = g.xL + g.r, b = g.xR - g.r, s = g.sag, H = g.H;
    var curve = function (x1, x2) { return ' C' + (x1 + (x2 - x1) / 3) + ',' + (y + s) + ' ' + (x1 + 2 * (x2 - x1) / 3) + ',' + (y + s) + ' ' + x2 + ',' + y; };
    if (kind === 'A0') return 'M-60,' + y + ' L' + a + ',' + y + curve(a, b) + ' Q' + g.xR + ',' + y + ' ' + g.xR + ',' + (y + g.r) + ' L' + g.xR + ',' + (H + 30);
    if (kind === 'A') return 'M' + g.xL + ',-30 L' + g.xL + ',' + (y - g.r) + ' Q' + g.xL + ',' + y + ' ' + a + ',' + y + curve(a, b) + ' Q' + g.xR + ',' + y + ' ' + g.xR + ',' + (y + g.r) + ' L' + g.xR + ',' + (H + 30);
    return 'M' + g.xR + ',-30 L' + g.xR + ',' + (y - g.r) + ' Q' + g.xR + ',' + y + ' ' + b + ',' + y + curve(b, a) + ' Q' + g.xL + ',' + y + ' ' + g.xL + ',' + (y + g.r) + ' L' + g.xL + ',' + (H + 30);
  }

  function buildTiles(g) {
    var kinds = ['A0', 'A', 'B'], out = {}, jobs = [];
    kinds.forEach(function (k, ki) {
      var c = drawTile(k, g, ki);
      out[k] = {};
      ['base', 'odd', 'even'].forEach(function (layer) {
        jobs.push(new Promise(function (res) {
          c[layer].toBlob(function (blob) { out[k][layer] = URL.createObjectURL(blob); res(); }, 'image/png');
        }));
      });
    });
    return Promise.all(jobs).then(function () { return out; });
  }

  function drawTile(kind, g, seed) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var mk = function () { var c = document.createElement('canvas'); c.width = Math.ceil(g.W * dpr); c.height = Math.ceil(g.H * dpr); var x = c.getContext('2d'); x.scale(dpr, dpr); x.lineCap = 'round'; return c; };
    var base = mk(), odd = mk(), even = mk();
    var ctx = base.getContext('2d'), R = rng(41 + seed * 101), th = g.th;
    var d = tilePath(kind, g), p2 = new Path2D(d);

    // measuring path
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    path.setAttribute('d', d); svg.appendChild(path); document.body.appendChild(svg);
    var L = path.getTotalLength();
    var at = function (s) { var a = path.getPointAtLength(Math.max(0, Math.min(L, s))), b = path.getPointAtLength(Math.min(L, s + 1.5)); var tx = b.x - a.x, ty = b.y - a.y, m = Math.hypot(tx, ty) || 1; return { x: a.x, y: a.y, tx: tx / m, ty: ty / m }; };

    // garland body + needles
    ctx.save(); ctx.translate(0, 5); ctx.strokeStyle = 'rgba(20,5,8,.33)'; ctx.lineWidth = 26 * th; ctx.stroke(p2); ctx.restore();
    ctx.strokeStyle = '#123322'; ctx.lineWidth = 18 * th; ctx.stroke(p2);
    var cols = ['#163a29', '#1d4a34', '#235a3f', '#2a6447', '#2E6B4E', '#367a57', '#45885f', '#5e9e74'];
    for (var s = 0; s < L; s += 2.1) {
      var q = at(s); if (q.y < -24 || q.y > g.H + 24) continue;
      var nx = -q.ty, ny = q.tx;
      for (var k = 0; k < 7; k++) {
        var off = (R() * 2 - 1) * 7 * th, sx = q.x + nx * off, sy = q.y + ny * off, side = R() < 0.5 ? -1 : 1;
        var ang = Math.atan2(q.ty, q.tx) + side * (0.5 + R() * 1.1) + (R() < 0.35 ? Math.PI : 0), len = (8 + R() * 10) * th;
        var ci = Math.min(cols.length - 1, Math.floor(R() * R() * cols.length * 1.6 + (k > 4 ? 3 : 0)));
        ctx.strokeStyle = R() < 0.025 ? 'rgba(240,246,240,.8)' : cols[ci];
        ctx.lineWidth = 1.4 + R() * 1.1;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); ctx.stroke();
      }
    }

    // ornaments
    var types = ['orb', 'candy', 'sock', 'flake', 'bow', 'orb', 'candy', 'flake', 'sock', 'bow'], oi = seed * 3;
    var hang = function (x) { orn(ctx, types[oi++ % types.length], x, yOn(g, x) + 12, g.S, oi); };
    for (var c = 0; c <= g.per; c++) { if (!g.desk && c > 0 && c < g.per) continue; hang(g.inL + g.slot * c); }
    for (c = 0; c < g.per; c++) {
      var cx = g.inL + g.slot * (c + 0.5), w = g.cw;
      if (g.desk) {
        orn(ctx, 'berry', cx - w * 0.42, yOn(g, cx - w * 0.42) + 2, g.S * 0.9);
        orn(ctx, 'bow', cx - w * 0.22, yOn(g, cx - w * 0.22) - 2, g.S * 0.85, c + seed);
        orn(ctx, 'orb', cx + w * 0.22, yOn(g, cx + w * 0.22) + 8, g.S * 0.7, c * 3 + seed + 1);
        orn(ctx, 'berry', cx + w * 0.42, yOn(g, cx + w * 0.42) + 2, g.S * 0.9);
      } else {
        orn(ctx, 'berry', cx - w * 0.32, yOn(g, cx - w * 0.32) + 2, g.S * 0.9);
        orn(ctx, 'bow', cx + w * 0.32, yOn(g, cx + w * 0.32) - 2, g.S * 0.85, c + seed);
      }
    }
    var xe = kind === 'B' ? g.xL : g.xR, inward = kind === 'B' ? 4 : -4;
    for (var t = 1; t <= 2; t++) orn(ctx, types[oi++ % types.length], xe + inward, g.gy + g.r + (g.H - g.gy - g.r) * t / 3, g.S, oi);

    // LED bulbs: dim on the base; lit copies on two overlays that take turns
    var idx = 0;
    for (s = 10; s < L; s += g.step) {
      q = at(s); if (q.y < 6 || q.y > g.H - 6) continue;
      var sd = idx % 2 ? 1 : -1, bnx = -q.ty * sd, bny = q.tx * sd;
      var a = Math.atan2(bny, bnx) - Math.PI / 2 + ((idx % 3) - 1) * 0.21;
      var bx = q.x + bnx * 6 * th, by = q.y + bny * 6 * th;
      bulb(ctx, bx, by, a, th, false);
      bulb((idx % 2 ? even : odd).getContext('2d'), bx, by, a, th, true);
      idx++;
    }
    svg.remove();
    return { base: base, odd: odd, even: even };
  }

  function bulb(ctx, x, y, a, s, lit) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
    if (lit) {
      var gr = ctx.createRadialGradient(0, 9, 0, 0, 9, 18);
      gr.addColorStop(0, 'rgba(255,228,138,.95)'); gr.addColorStop(0.45, 'rgba(255,214,92,.35)'); gr.addColorStop(1, 'rgba(255,214,92,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 9, 18, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#0f2a1c'; ctx.fillRect(-2.6, -1, 5.2, 5);
    }
    ctx.fillStyle = lit ? '#FFD65C' : '#8d7743';
    ctx.beginPath(); ctx.ellipse(0, 9.5, 4.2, 6.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (lit ? .7 : .35) + ')';
    ctx.beginPath(); ctx.ellipse(-1.4, 7.5, 1.1, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function orn(ctx, type, x, y, s, v) {
    v = v || 0;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineCap = 'round';
    var hook = function () { ctx.strokeStyle = '#E2C548'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -2); ctx.stroke(); };
    if (type === 'orb') {
      var pal = [['#d43a52', '#7a1426'], ['#F2D46B', '#b08a20'], ['#F4B5A4', '#c46f62'], ['#3d8a63', '#174a33']][v % 4];
      hook(); ctx.fillStyle = '#E2C548'; ctx.fillRect(-4, -4, 8, 6);
      var gr = ctx.createRadialGradient(-4, 7, 1, 0, 11, 12); gr.addColorStop(0, pal[0]); gr.addColorStop(1, pal[1]);
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 11, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-4.5, 6, 3.5, 2.2, -0.52, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(253,239,178,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-11, 11); ctx.quadraticCurveTo(0, 16, 11, 11); ctx.stroke();
    } else if (type === 'candy') {
      hook(); ctx.rotate(0.14);
      var cane = new Path2D('M2,30 L2,6 A7,7 0 0 0 -12,6');
      ctx.lineWidth = 6; ctx.strokeStyle = '#FFF9EF'; ctx.stroke(cane);
      ctx.lineCap = 'butt'; ctx.setLineDash([3.2, 4]); ctx.strokeStyle = '#C8102E'; ctx.stroke(cane); ctx.setLineDash([]);
    } else if (type === 'flake') {
      hook(); ctx.translate(0, 12); ctx.strokeStyle = '#FFF9EF'; ctx.lineWidth = 2;
      for (var i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); ctx.stroke(new Path2D('M0,0 L0,-13 M0,-8 L-4,-11 M0,-8 L4,-11')); ctx.restore(); }
      ctx.fillStyle = '#F6DC93'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'sock') {
      hook(); ctx.rotate(-0.1);
      ctx.fillStyle = '#B3122E'; ctx.fill(new Path2D('M-7,6 L7,6 L7,24 Q7,30 13,30 L17,30 Q22,30 22,35 Q22,40 16,40 L0,40 Q-7,40 -7,33 Z'));
      ctx.strokeStyle = 'rgba(246,220,147,.8)'; ctx.lineWidth = 2; ctx.stroke(new Path2D('M-7,24 L7,24 M-7,30 L4,30'));
      ctx.fillStyle = '#FFF9EF'; ctx.fill(new Path2D('M-6,-1 H6 Q9,-1 9,2 V5 Q9,8 6,8 H-6 Q-9,8 -9,5 V2 Q-9,-1 -6,-1Z'));
      ctx.beginPath(); ctx.arc(16, 37, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'bow') {
      var red = v % 2, c1 = red ? '#C8102E' : '#E2C548', c2 = red ? '#8a0b20' : '#b08a20';
      ctx.fillStyle = c1; ctx.strokeStyle = c2; ctx.lineWidth = 1;
      ['M0,2 L-15,-7 Q-18,2 -15,11 Z', 'M0,2 L15,-7 Q18,2 15,11 Z', 'M-2,4 L-7,20 L-3,17 L-1,21 Z', 'M2,4 L7,20 L3,17 L1,21 Z'].forEach(function (pd) { var pp = new Path2D(pd); ctx.fill(pp); ctx.stroke(pp); });
      ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 2, 4, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'berry') {
      ctx.fillStyle = '#2E6B4E'; ctx.fill(new Path2D('M0,0 Q-9,-6 -14,-2 Q-9,0 0,0 Z M0,0 Q9,-7 14,-3 Q8,0 0,0Z'));
      [[-3, 3, '#C8102E'], [3.5, 2, '#d62a45'], [0, -1.5, '#b30f2a']].forEach(function (b) { ctx.fillStyle = b[2]; ctx.beginPath(); ctx.arc(b[0], b[1], 3.3, 0, Math.PI * 2); ctx.fill(); });
    }
    ctx.restore();
  }

  /* ---------- focused letter ---------- */
  function renderPanel() {
    if (!desk) { renderSpotMobile(); return; }
    var holder = $('ww-panel-card'), w = Number(ww.dataset.cardw) || 420;
    var showSel = sel >= 0 && sel < view.length, i = showSel ? sel : spot;
    $('ww-panel-label').textContent = showSel ? '💌 Lá thư bạn chọn' : (paused() ? '⏸ Lá thư ngẫu nhiên · đang dừng' : '✨ Lá thư ngẫu nhiên');
    $('ww-ctl-random').hidden = showSel; $('ww-ctl-sel').hidden = !showSel;
    if (i < 0 || !view[i]) { holder.innerHTML = ''; return; }
    holder.innerHTML = fullCard(view[i], w);
    fitNames(holder); wireMore(holder);
  }
  function renderSpotMobile() {
    var holder = $('ww-spot-m-card');
    holder.innerHTML = spot >= 0 && view[spot] ? '<div class="lc-fade">' + squareCard(view[spot], true, true) + '</div>' : '';
    fitNames(holder); wireMore(holder);
  }
  function markSel() {
    wallEl.querySelectorAll('.ww-card.sel').forEach(function (b) { b.classList.remove('sel'); });
    if (sel >= 0) { var b = wallEl.querySelector('.ww-card[data-i="' + sel + '"]'); if (b) { b.classList.add('sel'); if (desk) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
  }
  function pick(i) {
    sel = i; markSel();
    if (desk) { stopSpot(); renderPanel(); } else openOverlay();
    track('wish_wall_open', { mode: desk ? 'panel' : 'overlay' });
  }
  function step(d) {
    if (!view.length) return;
    sel = (sel + d + view.length) % view.length; markSel();
    if (desk) renderPanel(); else renderOverlay();
  }

  /* random letter */
  function nextSpot() {
    if (!view.length) { spot = -1; return; }
    var hl = []; for (var h = 0; h < view.length; h++) if (view[h]._hl) hl.push(h);
    if (hl.length) { spot = hl[(hl.indexOf(spot) + 1) % hl.length]; return; }   // Highlight: in order
    if (view.length === 1) { spot = 0; return; }
    var n; do { n = Math.floor(Math.random() * view.length); } while (n === spot);
    spot = n;
  }
  // Timer with pause/resume: hovering (mouse) or pressing (finger) pauses it; a tap/click keeps it paused.
  function bar() { return $('ww-bar'); }
  function runBar(fresh) { var b = bar(); if (fresh) { b.classList.remove('run'); void b.offsetWidth; b.classList.add('run'); } b.style.animationPlayState = 'running'; }
  function schedule() { clearTimeout(spotT); spotAt = Date.now(); spotT = setTimeout(advance, spotLeft); }
  function advance() {
    spotT = null;
    if (document.hidden || !$('ww-overlay').hidden) { spotLeft = 1500; schedule(); return; }
    nextSpot(); renderPanel(); spotLeft = SPOT_MS; runBar(true); schedule();
  }
  var readPause = false, readT = null;
  function paused() { return hoverPause || pinPause || readPause; }
  function reading() {   // called on scroll / touch inside the random letter
    readPause = true; pauseSpot();
    clearTimeout(readT);
    readT = setTimeout(function () { readPause = false; resumeSpot(); }, 5000);
  }
  function pauseSpot() {
    if (spotT) { clearTimeout(spotT); spotT = null; spotLeft = Math.max(0, spotLeft - (Date.now() - spotAt)); }
    bar().style.animationPlayState = 'paused'; pauseLabel();
  }
  function resumeSpot() {
    pauseLabel();
    if (spotT || paused() || (desk && sel >= 0) || view.length < 2) return;
    runBar(false); schedule();
  }
  function pauseLabel() {
    if (desk && sel < 0) $('ww-panel-label').textContent = paused() ? '⏸ Lá thư ngẫu nhiên · đang dừng' : '✨ Lá thư ngẫu nhiên';
  }
  function stopSpot() { clearTimeout(spotT); spotT = null; bar().classList.remove('run'); }
  function startSpot(fresh) {
    stopSpot(); pinPause = false; readPause = false; clearTimeout(readT);
    if (fresh || spot < 0 || spot >= view.length) nextSpot();
    renderPanel();
    if (desk && sel >= 0) return;
    if (view.length > 1) {
      spotLeft = SPOT_MS; runBar(true);
      if (paused()) pauseSpot(); else schedule();
    }
  }

  /* mobile overlay */
  function openOverlay() { $('ww-overlay').hidden = false; document.body.classList.add('ww-noscroll'); renderOverlay(); }
  function closeOverlay() { var o = $('ww-overlay'); if (o.hidden) return; o.hidden = true; document.body.classList.remove('ww-noscroll'); sel = -1; markSel(); }
  function renderOverlay() {
    if (sel < 0 || !view[sel]) return;
    var w = Math.min(window.innerWidth - 40, (window.innerHeight - 170) * 297 / 420, 520);
    var holder = $('ww-modal-card');
    holder.innerHTML = fullCard(view[sel], w);
    fitNames(holder); wireMore(holder);
    $('ww-pos').textContent = (sel + 1) + ' / ' + view.length;
  }

  /* ---------- events ---------- */
  wallEl.addEventListener('click', function (e) {
    var b = e.target.closest('.ww-card'); if (!b) return;
    pick(Number(b.dataset.i));
  });
  var pc = $('ww-panel-card');
  pc.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && desk && sel < 0) { hoverPause = true; pauseSpot(); } });
  pc.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hoverPause = false; resumeSpot(); } });
  pc.addEventListener('click', function () {
    if (!desk || sel >= 0) return;
    pinPause = !pinPause;
    if (pinPause) pauseSpot(); else resumeSpot();
  });
  pc.addEventListener('scroll', function () { if (desk && sel < 0) reading(); }, true);   // touch laptops / trackpads
  var sm = $('ww-spot-m-card');
  sm.addEventListener('pointerdown', reading);
  sm.addEventListener('scroll', reading, true);
  $('ww-spot-m-card').addEventListener('click', function () { if (spot >= 0) pick(spot); });
  $('ww-spot-m-open').addEventListener('click', function () { if (spot >= 0) pick(spot); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]'); if (!a) return;
    var act = a.dataset.act;
    if (act === 'close') closeOverlay();
    else if (act === 'prev') step(-1);
    else if (act === 'next') step(1);
    else if (act === 'shuffle') startSpot(true);
    else if (act === 'random') { sel = -1; markSel(); startSpot(true); }
  });
  document.addEventListener('keydown', function (e) {
    var ov = !$('ww-overlay').hidden;
    if (e.key === 'Escape' && ov) closeOverlay();
    if ((ov || (desk && sel >= 0)) && !/input|textarea/i.test(e.target.tagName)) {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    }
  });
  // swipe between letters in the overlay
  (function () {
    var x0 = null, y0 = 0, m = document.querySelector('.ww-modal');
    m.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    m.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    }, { passive: true });
  })();
  $('ww-chips').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    filter = b.dataset.f || ''; applyFilter();
  });
  var qt; $('ww-q').addEventListener('input', function () { clearTimeout(qt); var v = this.value; qt = setTimeout(function () { query = v; applyFilter(); }, 220); });
  var rt; window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (all.length) { layout(false); if (!desk && sel >= 0) renderOverlay(); } }, 200);
  });

  /* ---------- start ---------- */
  // Re-fit names once the handwriting font has loaded (widths change).
  if (document.fonts) {
    var refit = function () { fitNames(document); };
    if (document.fonts.load) document.fonts.load('20px "Patrick Hand"', 'Chị Hạnh').then(refit, refit);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', refit);
  }
  if (Date.now() < OPEN_AT) waitForOpening(); else load();
})();
