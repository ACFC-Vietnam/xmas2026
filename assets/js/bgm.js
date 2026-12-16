/* Background music: an instrumental Christmas medley, made for this site (public-domain melodies).
   Loaded once by the site frame (/index.html), so the music keeps playing while visitors move between pages.
   - On by default. Browsers block sound until the visitor interacts, so it starts (with a fade-in)
     on the first tap / click / key press anywhere on the page.
   - The 🔊 / 🔇 button turns it off or on. The choice is remembered on every page.
   - The playing position carries over between pages, so the song doesn't restart each time.
   - Pauses while the tab is hidden or the phone is locked. */
(function () {
  // Only one player: never run inside a page that is shown in the site frame.
  try { if (window.top !== window.self && window.parent.__xmasShell) return; } catch (e) {}
  var me = document.currentScript && document.currentScript.src;
  var AUDIO_DIR = me ? me.replace(/js\/bgm\.js.*$/, 'audio/') : '/xmas2026/assets/audio/';
  // One song per area: the Wish Wall has its own track, every other page shares the medley.
  var TRACKS = { main: AUDIO_DIR + 'xmas-medley.mp3', wall: AUDIO_DIR + 'wish-wall.mp3?v=1' };
  function trackFor(page) { return /^wish-wall\//.test(page || '') ? 'wall' : 'main'; }
  var track = trackFor(new URLSearchParams(location.search).get('p'));
  var SRC = TRACKS[track];
  var TARGET = 0.38;        // music level (0-1)
  var FADE_IN = 2.5;        // seconds
  var FADE_OUT = 0.6;
  var PREF_KEY = 'xmasBgm'; // 'on' | 'off'
  var POS_BASE = 'xmasBgmPos';
  function posKey(k) { return k === 'main' ? POS_BASE : POS_BASE + ':' + k; }

  function getPref() { try { return localStorage.getItem(PREF_KEY) || 'on'; } catch (e) { return 'on'; } }
  function setPref(v) { try { localStorage.setItem(PREF_KEY, v); } catch (e) {} }

  var audio = new Audio();
  audio.src = SRC;
  audio.loop = true;
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');

  // Resume where this song left off last time (within 10 minutes).
  function restorePos(k) {
    try {
      var saved = JSON.parse(sessionStorage.getItem(posKey(k)) || 'null');
      if (saved && Date.now() - saved.at < 600000) {
        audio.addEventListener('loadedmetadata', function () {
          if (audio.duration) audio.currentTime = saved.t % audio.duration;
        }, { once: true });
      }
    } catch (e) {}
  }
  restorePos(track);
  function savePos() {
    try { sessionStorage.setItem(posKey(track), JSON.stringify({ t: audio.currentTime || 0, at: Date.now() })); } catch (e) {}
  }
  // The wall song is missing or broken → fall back to the medley.
  audio.addEventListener('error', function () {
    if (track !== 'main') { track = 'main'; audio.src = TRACKS.main; restorePos('main'); if (playing) audio.play().catch(function () {}); }
  });

  // Volume goes through Web Audio so the fade also works on iPhone (where audio.volume is read-only).
  var ctx = null, gain = null;
  function ensureGraph() {
    if (ctx) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(audio).connect(gain);
      gain.connect(ctx.destination);
    } catch (e) { ctx = null; gain = null; }
  }
  function fadeTo(v, secs) {
    if (gain && ctx) {
      var now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(v, now + secs);
    } else {
      // fallback: step audio.volume
      var start = audio.volume, t0 = performance.now();
      (function step(t) {
        var k = Math.min(1, (t - t0) / (secs * 1000));
        try { audio.volume = start + (v - start) * k; } catch (e) {}
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    }
  }

  // ---------- button ----------
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bgm-btn';
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="spk" d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/>' +
    '<path class="wave" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' +
    '<path class="mute" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>' +
    '<span class="bgm-hint">Chạm để bật nhạc 🎵</span>';
  document.body.appendChild(btn);

  var playing = false, waiting = false, resumeOnShow = false;
  function render() {
    var on = getPref() === 'on';
    btn.classList.toggle('is-playing', playing);
    btn.classList.toggle('is-off', !on);
    btn.classList.toggle('is-waiting', on && !playing && waiting);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? 'Tắt nhạc' : 'Bật nhạc');
    btn.title = on ? 'Tắt nhạc' : 'Bật nhạc';
  }

  var attempt = 0;
  function play() {
    var id = ++attempt;
    ensureGraph();
    if (gain) gain.gain.value = 0; else audio.volume = 0;
    // Both calls must happen synchronously inside the gesture handler.
    var r = ctx ? ctx.resume() : null;
    var p = audio.play();
    var timeout = new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, 1200); });
    return Promise.race([Promise.all([r, p]), timeout]).then(function () {
      // Some browsers let play() succeed but keep the audio graph muted until a real gesture.
      if (ctx && ctx.state !== 'running') throw new Error('suspended');
      if (id !== attempt && playing) return;
      playing = true; waiting = false; render();
      fadeTo(TARGET, FADE_IN);
    }).catch(function (err) {
      if (id === attempt && !playing) audio.pause(); // never stop a newer attempt that worked
      throw err;
    });
  }
  function stop() {
    playing = false; render();
    fadeTo(0, FADE_OUT);
    setTimeout(function () { if (!playing) { audio.pause(); savePos(); } }, FADE_OUT * 1000 + 50);
  }

  // First touch anywhere starts the music (if it's on).
  var GESTURES = ['pointerdown', 'touchend', 'keydown'];
  function onGesture(e) {
    if (e && e.target && e.target.nodeType === 1 && btn.contains(e.target)) return; // the button handles itself
    if (getPref() !== 'on' || playing) return detachGesture();
    play().then(detachGesture, function () {});
  }
  function attachGesture() { waiting = true; render(); GESTURES.forEach(function (g) { document.addEventListener(g, onGesture, true); }); }
  function detachGesture() { GESTURES.forEach(function (g) { document.removeEventListener(g, onGesture, true); }); }

  btn.addEventListener('click', function () {
    if (getPref() === 'on' && (playing || !waiting)) {
      setPref('off'); detachGesture(); stop();
      if (window.xmasTrack) window.xmasTrack('bgm_toggle', { state: 'off' });
    } else {
      setPref('on'); detachGesture();
      play().catch(function () { attachGesture(); });
      if (window.xmasTrack) window.xmasTrack('bgm_toggle', { state: 'on' });
    }
  });

  // Pause while hidden, carry on when back.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      resumeOnShow = playing;
      if (playing) { audio.pause(); playing = false; savePos(); render(); }
    } else if (resumeOnShow && getPref() === 'on') {
      resumeOnShow = false;
      play().catch(function () { attachGesture(); });
    }
  });
  window.addEventListener('pagehide', savePos);
  setInterval(function () { if (playing) savePos(); }, 2000);

  // Switch songs when the visitor moves between the Wish Wall and the other pages (short crossfade).
  var switching = 0;
  function setTrack(k) {
    if (!TRACKS[k] || k === track) return;
    savePos();
    var id = ++switching, was = playing;
    var swap = function () {
      if (id !== switching) return;
      track = k; audio.src = TRACKS[k]; restorePos(k);
      if (was && getPref() === 'on') {
        var p = audio.play();
        if (p && p.then) p.then(function () { playing = true; render(); fadeTo(TARGET, 1.2); }, function () { playing = false; attachGesture(); });
        else fadeTo(TARGET, 1.2);
      }
    };
    if (was) { fadeTo(0, 0.5); setTimeout(swap, 520); } else swap();
  }

  // Pages shown inside the site frame (see assets/js/frame.js) forward their taps here.
  window.xmasBgm = { gesture: function () { onGesture(null); }, page: function (rel) { setTrack(trackFor(rel)); } };

  // Start: try straight away (allowed when the visitor already interacted with the site),
  // otherwise wait for the first touch.
  render();
  if (getPref() === 'on') {
    attachGesture();
    play().then(detachGesture, function () {});
  }
})();
