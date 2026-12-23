/* Wish Status page: countdown until opening, then key lookup against the Apps Script web app.
   The Apps Script also refuses lookups before the opening time, so this client-side lock is cosmetic. */
(function () {
  var cfg = window.XMAS_CONFIG || {};
  var openAt = Date.parse(cfg.wishStatusOpenAt || '2026-12-18T00:00:00+07:00');
  var $ = function (id) { return document.getElementById(id); };

  var vLocked = $('view-locked'), vLookup = $('view-lookup'), vResult = $('view-result');
  var timer = null;

  function show(view) {
    [vLocked, vLookup, vResult].forEach(function (v) { v.hidden = v !== view; });
  }

  /* ---------- Countdown ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var ms = openAt - Date.now();
    if (ms <= 0) { clearInterval(timer); startLookup(); return; }
    var s = Math.floor(ms / 1000);
    $('cd-d').textContent = Math.floor(s / 86400);
    $('cd-h').textContent = pad(Math.floor(s % 86400 / 3600));
    $('cd-m').textContent = pad(Math.floor(s % 3600 / 60));
    $('cd-s').textContent = pad(s % 60);
  }

  /* ---------- Lookup ---------- */
  var form = $('lookup-form'), input = $('key-input'), btn = $('lookup-btn'), err = $('lookup-error');

  function startLookup() {
    show(vLookup);
    var m = location.hash.match(/key=([A-Za-z0-9]{3,20})/);
    if (m) { input.value = m[1]; history.replaceState(null, '', location.pathname); }
    input.focus({ preventScroll: true });
  }

  function setError(text) { err.textContent = text; err.hidden = !text; }

  form.addEventListener('submit', function (e) {
    if (Date.now() < openAt) { e.preventDefault(); show(vLocked); tick(); clearInterval(timer); timer = setInterval(tick, 1000); return; }  // page left open across a lock
    e.preventDefault();
    var key = input.value.trim().replace(/\s+/g, '');
    setError('');
    if (!/^[A-Za-z0-9]{3,20}$/.test(key)) { setError('Chìa khoá chỉ gồm chữ và số thôi nè, bạn kiểm tra lại nhé.'); return; }
    if (!cfg.appsScriptUrl) { setError('Trang tra cứu chưa được kết nối dữ liệu. Bạn quay lại sau nhé!'); return; }

    btn.disabled = true; btn.textContent = 'Đang mở thư…';
    var url = cfg.appsScriptUrl + (cfg.appsScriptUrl.indexOf('?') > -1 ? '&' : '?') + 'key=' + encodeURIComponent(key);
    fetch(url, { method: 'GET', redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var code = data && data.code;
        window.xmasTrack && window.xmasTrack('wish_lookup', { result: data && data.ok ? 'found' : String(code || 'error').toLowerCase() });
        if (data && data.ok) { render(data.wish); return; }
        if (code === 'NOT_OPEN') { show(vLocked); timer = setInterval(tick, 1000); tick(); return; }
        if (code === 'NOT_FOUND') setError('Không tìm thấy lá thư nào với chìa khoá này. Bạn kiểm tra lại chữ hoa, chữ thường nhé 🔍');
        else if (code === 'INVALID_KEY') setError('Chìa khoá chưa đúng định dạng, bạn kiểm tra lại nhé.');
        else setError('Có chút trục trặc rồi, bạn thử lại sau ít phút nhé 🙏');
      })
      .catch(function () { setError('Không kết nối được hòm thư. Bạn kiểm tra mạng rồi thử lại nhé 🙏'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Mở thư ✉️'; });
  });

  // Santa's reply (23/12, wording from management): 4 groups × 4 sentences, one picked at random
  // on every unlock. The group comes from HR's "Category" column; if it is blank, from "Trạng thái".
  var GROUPS = {
    1: { icon: '🎁', joy: true, lines: [   // Điều ước được thực hiện hoàn toàn
      'Điều ước của bạn đã thành hiện thực! Chúc bạn một mùa Giáng sinh thật hạnh phúc! ❤️',
      'Một chút phép màu Giáng sinh dành riêng cho bạn!',
      'ACFC rất vui khi được cùng bạn biến điều ước thành hiện thực!',
      'Hy vọng món quà nhỏ sẽ mang đến niềm vui thật lớn cho bạn!'] },
    2: { icon: '🎀', joy: true, lines: [   // Điều ước khó thực hiện, thay thế bằng món quà khác
      'Điều ước của bạn hơi khó với ông già Noel, nhưng hy vọng món quà nhỏ này vẫn khiến bạn vui!',
      'Chưa thể thực hiện đúng điều ước, nhưng ông già Noel đã chuẩn bị một bất ngờ dành riêng cho bạn!',
      'Một món quà nhỏ thay cho điều ước lớn, mong bạn vẫn cảm nhận được phép màu Giáng sinh!',
      'Điều ước chưa trọn vẹn, nhưng niềm vui thì vẫn phải có nhé!'] },
    3: { icon: '💌', lines: [              // Điều ước chỉ là lời chúc
      'Cảm ơn bạn đã gửi gắm lời chúc thật dễ thương. Chúc điều ước của bạn sớm thành hiện thực!',
      'Cảm ơn bạn đã cùng ACFC lan tỏa những điều ước yêu thương. Chúc bạn luôn hạnh phúc!',
      'Lời chúc của bạn đã làm mùa Giáng sinh thêm ý nghĩa. Mong những điều tốt đẹp nhất sẽ đến với bạn!',
      'Cảm ơn bạn đã tham gia Make A Wish. Hy vọng một ngày nào đó, điều ước của bạn sẽ thành hiện thực!'] },
    4: { icon: '⭐', lines: [              // Điều ước vượt quá khả năng của ông già Noel năm nay
      'Điều ước này hơi vượt quá phép màu của ông già Noel năm nay. Hẹn bạn mùa Giáng sinh tiếp theo nhé!',
      'Ông già Noel đã cố gắng hết sức nhưng vẫn chưa thể thực hiện điều ước này. Hẹn bạn mùa sau với nhiều phép màu hơn!',
      'Điều ước lớn cần thêm chút thời gian. Hẹn bạn mùa Giáng sinh năm sau nhé!',
      'Năm nay chưa thể biến điều ước thành hiện thực, nhưng hy vọng phép màu sẽ đến với bạn vào mùa Giáng sinh tiếp theo!'] }
  };
  // HR Category → group (by meaning: Category 2 = well-wishes, Category 3 = partly granted).
  var CATEGORY_TO_GROUP = { 1: 1, 2: 3, 3: 2, 4: 4 };
  // Fallback when Category is blank: the old status sentences (accent-insensitive key phrase).
  var STATUS_TO_GROUP = [
    ['dang chuan bi', 1], ['bat ngo', 2], ['co het suc', 2],
    ['hon tat ca', 3], ['giang sinh vui ve', 3], ['dip khac', 4], ['kho qua', 4]
  ];
  function fold(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase(); }
  function replyKind(status, category) {
    var g = CATEGORY_TO_GROUP[String(category || '').trim()];
    if (!g) {
      var f = fold(status);
      for (var i = 0; i < STATUS_TO_GROUP.length && !g; i++) if (f.indexOf(STATUS_TO_GROUP[i][0]) !== -1) g = STATUS_TO_GROUP[i][1];
    }
    if (!g) return String(status || '').trim() ? { kind: 'other', icon: '✉️', text: status } : { kind: 'waiting', icon: '⏳', text: 'Đang chờ cập nhật' };
    var G = GROUPS[g];
    return { kind: 'g' + g, icon: G.icon, joy: G.joy, text: G.lines[Math.floor(Math.random() * G.lines.length)] };
  }

  function text(id, value) { $(id).textContent = value || ''; }
  function row(id, value) { $(id).hidden = !value; }

  function render(w) {
    w = w || {};
    var st = replyKind(w.status, w.category);
    text('r-status', st.text);
    $('r-icon').textContent = st.icon;
    $('r-reply').setAttribute('data-kind', st.kind);
    if (st.joy) $('r-reply').setAttribute('data-joy', ''); else $('r-reply').removeAttribute('data-joy');
    // HR uses "Ghi chú" for internal notes: never show it to employees.
    text('r-status-note', ''); $('r-status-note').hidden = true;
    text('r-date', w.submittedAt ? 'Gửi lúc ' + w.submittedAt : '');

    var self = /bản thân/i.test(w.recipientType || '') || !w.recipientName;
    text('r-greeting', self ? 'Gửi chính mình thân mến,' : 'Gửi ' + w.recipientName + ' thân mến,');

    text('r-gift', w.gift); row('row-gift', w.gift);
    text('r-reason', w.reason); row('row-reason', w.reason);
    text('r-message', w.message); row('row-message', w.message);
    text('r-sender', w.senderName);
    text('r-sender-team', w.senderTeam);
    show(vResult);
    vResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('btn-another').addEventListener('click', function () {
    input.value = ''; setError(''); startLookup();
  });

  /* ---------- Boot ---------- */
  if (Date.now() < openAt) { show(vLocked); tick(); timer = setInterval(tick, 1000); }
  else startLookup();
})();
