/* Falling snow: blurred, out-of-focus dots in the distance + rotating six-armed crystals up close.
   Crystals are drawn once to small off-screen canvases (sprites) and reused every frame,
   so it costs about the same as plain dots. Pauses when the tab is hidden; off for reduced motion. */
(function () {
  var canvas = document.getElementById('snow');
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var ctx = canvas.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var flakes = [], w = 0, h = 0, running = true;

  var CRYSTAL_SHARE = 0.32;               // ~1 in 3 flakes is a crystal, the rest are dots
  var COLOR = 'rgba(255, 248, 230, 1)';   // warm white, matches the KV cream
  var SPRITE_PX = 64;                      // sprite resolution (scaled down when drawn)

  /* ---------- crystal designs ---------- */
  function makeSprite(design) {
    var c = document.createElement('canvas');
    c.width = c.height = SPRITE_PX * dpr;
    var g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.translate(SPRITE_PX / 2, SPRITE_PX / 2);
    g.strokeStyle = COLOR;
    g.fillStyle = COLOR;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(255, 240, 200, .55)';
    g.shadowBlur = 3;
    var R = SPRITE_PX / 2 - 5;
    g.lineWidth = R * 0.11;

    for (var i = 0; i < 6; i++) {
      g.save();
      g.rotate(i * Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -R);                      // main arm
      if (design === 0) {                                   // classic: two pairs of branches
        branch(g, R * 0.42, R * 0.30);
        branch(g, R * 0.70, R * 0.22);
      } else if (design === 1) {                            // fern: three short branch pairs
        branch(g, R * 0.30, R * 0.20);
        branch(g, R * 0.52, R * 0.24);
        branch(g, R * 0.74, R * 0.16);
      } else {                                              // star: arrow tips + dot
        g.moveTo(-R * 0.16, -R * 0.78); g.lineTo(0, -R * 0.62); g.lineTo(R * 0.16, -R * 0.78);
      }
      g.stroke();
      if (design === 2) { g.beginPath(); g.arc(0, -R * 0.42, R * 0.07, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
    // small hexagon heart
    g.beginPath();
    for (var k = 0; k < 6; k++) {
      var a = k * Math.PI / 3, r = R * 0.14;
      g[k ? 'lineTo' : 'moveTo'](Math.sin(a) * r, -Math.cos(a) * r);
    }
    g.closePath(); g.fill();
    return c;
  }
  function branch(g, at, len) {
    g.moveTo(0, -at); g.lineTo(-len, -at - len);
    g.moveTo(0, -at); g.lineTo(len, -at - len);
  }
  var sprites = [makeSprite(0), makeSprite(1), makeSprite(2)];

  /* ---------- blurred far-away dots ----------
     A soft radial-gradient sprite gives an out-of-focus look (like a camera's depth of field)
     without ctx.filter, which older iPhones don't support and which is slow per frame. */
  function makeBlurDot(softness) {
    var size = 48, c = document.createElement('canvas');
    c.width = c.height = size * dpr;
    var g = c.getContext('2d');
    g.scale(dpr, dpr);
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 248, 230, 1)');
    grad.addColorStop(softness, 'rgba(255, 248, 230, .55)');
    grad.addColorStop(1, 'rgba(255, 248, 230, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }
  var blurDots = [makeBlurDot(0.35), makeBlurDot(0.2)]; // slightly soft, very soft

  /* ---------- particles ---------- */
  function make(anywhere) {
    var crystal = Math.random() < CRYSTAL_SHARE;
    var size = crystal ? 9 + Math.random() * 13 : 5 + Math.random() * 7; // px: crystal diameter / blurred-dot diameter
    return {
      crystal: crystal,
      sprite: crystal ? sprites[(Math.random() * sprites.length) | 0] : blurDots[(Math.random() * blurDots.length) | 0],
      size: size,
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -24,
      // closer (bigger) crystals fall a bit faster; dots drift slowly in the distance
      speed: crystal ? 0.25 + size * 0.02 + Math.random() * 0.15 : 0.18 + Math.random() * 0.25,
      drift: Math.random() * 0.4 - 0.2,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.008,
      alpha: crystal ? 0.7 + Math.random() * 0.3 : 0.3 + Math.random() * 0.4
    };
  }

  function resize() {
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.round(Math.min(110, (w * h) / 14000));
    while (flakes.length < target) flakes.push(make(true));
    flakes.length = target;
  }

  function tick(t) {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.speed;
      f.x += f.drift + Math.sin(t / 2200 + f.phase) * 0.22;
      if (f.y > h + 24) { flakes[i] = make(false); continue; }
      ctx.globalAlpha = f.alpha;
      if (f.crystal) {
        f.angle += f.spin;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(f.sprite, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
      } else {
        ctx.drawImage(f.sprite, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running) requestAnimationFrame(tick);
  });
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(tick);
})();
