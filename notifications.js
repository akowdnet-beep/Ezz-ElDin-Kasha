/* Kasha admin messages & updates — bell at the top, like Tawthiq Sudan admin send. */
(function () {
  'use strict';
  var READ_KEY = 'kasha_read_notifications';
  var SEEN_KEY = 'kasha_seen_notifications';
  var items = [];
  var firstLoad = true;
  var TYPES = {
    message: { icon: '✉️', label: 'رسالة الإدارة' },
    update: { icon: '✨', label: 'تحديث' },
    announcement: { icon: '📣', label: 'إعلان' }
  };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadSet(key) {
    try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch (e) { return new Set(); }
  }
  function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-300))); } catch (e) {}
  }
  var read = loadSet(READ_KEY);
  var seen = loadSet(SEEN_KEY);
  var style = document.createElement('style');
  style.textContent =
    '.kasha-bell{position:relative}' +
    '.kasha-bell .k-badge{position:absolute;top:-4px;inset-inline-end:-4px;min-width:18px;height:18px;padding:0 4px;border-radius:99px;background:#e03131;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center;border:2px solid var(--bg,#fff)}' +
    '.kasha-bell.ring{animation:kashaRing .6s ease}' +
    '@keyframes kashaRing{0%,100%{transform:rotate(0)}25%{transform:rotate(14deg)}50%{transform:rotate(-12deg)}75%{transform:rotate(8deg)}}' +
    '.k-noti-ov{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:flex-end;justify-content:center}' +
    '.k-noti-sheet{background:var(--card,#fff);color:var(--ink,#111);width:min(560px,100%);max-height:88dvh;border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden}' +
    '.k-noti-head{display:flex;align-items:center;gap:8px;padding:16px 18px 10px}' +
    '.k-noti-head b{font-size:18px;flex:1}' +
    '.k-noti-head button{border:0;background:var(--soft,#eef3f1);color:inherit;border-radius:99px;padding:7px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}' +
    '.k-noti-list{overflow:auto;padding:4px 14px 18px;display:flex;flex-direction:column;gap:10px}' +
    '.k-noti-item{display:flex;gap:11px;text-align:start;width:100%;border:1px solid var(--line,#e3e8e5);background:var(--card,#fff);color:inherit;border-radius:16px;padding:13px;font:inherit;cursor:pointer}' +
    '.k-noti-item.unread{border-color:var(--gr,#0a7d4f);background:var(--soft,#eef7f2)}' +
    '.k-noti-ic{font-size:22px;line-height:1.2}' +
    '.k-noti-item h4{margin:0 0 3px;font-size:15px}' +
    '.k-noti-item p{margin:0;font-size:13.5px;line-height:1.65;opacity:.85;white-space:pre-wrap}' +
    '.k-noti-meta{font-size:11.5px;opacity:.65;margin-top:6px}' +
    '.k-noti-dot{width:9px;height:9px;border-radius:99px;background:#e03131;flex:none;margin-top:6px}' +
    '.k-noti-empty{text-align:center;padding:38px 16px;opacity:.75;line-height:1.8}';
  document.head.appendChild(style);
  var bell = document.createElement('button');
  bell.type = 'button';
  bell.className = 'ib kasha-bell';
  bell.id = 'kashaBell';
  bell.title = 'الإشعارات';
  bell.setAttribute('aria-label', 'رسائل الإدارة والتحديثات');
  bell.innerHTML = '🔔';
  bell.addEventListener('click', openPanel);
  function placeBell() {
    var box = document.querySelector('.hdr');
    if (box && bell.parentNode !== box) box.insertBefore(bell, document.getElementById('btnTheme'));
  }
  function unreadCount() {
    return items.filter(function (n) { return !read.has(String(n.id)); }).length;
  }
  function renderBadge(ring) {
    var c = unreadCount();
    bell.innerHTML = '🔔' + (c ? '<span class="k-badge">' + (c > 99 ? '99+' : c) + '</span>' : '');
    bell.setAttribute('aria-label', 'رسائل الإدارة والتحديثات' + (c ? ' — ' + c + ' غير مقروءة' : ''));
    if (ring && c) { bell.classList.remove('ring'); void bell.offsetWidth; bell.classList.add('ring'); }
  }
  function fmtDate(v) {
    var d = new Date(v);
    if (isNaN(d)) return '';
    try { return d.toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return d.toLocaleString(); }
  }
  function safeUrl(u) {
    u = String(u || '').trim();
    return /^(https?:\/\/|#|\.?\/[a-z0-9])/i.test(u) ? u : '';
  }
  function openPanel() {
    closePanel();
    var ov = document.createElement('div');
    ov.className = 'k-noti-ov';
    ov.id = 'kashaNotiPanel';
    var canAsk = ('Notification' in window) && Notification.permission === 'default';
    ov.innerHTML =
      '<div class="k-noti-sheet" role="dialog" aria-label="الإشعارات">' +
      '<div class="k-noti-head"><b>🔔 الإشعارات</b>' +
      (canAsk ? '<button type="button" data-k="enable">تفعيل التنبيهات</button>' : '') +
      (unreadCount() ? '<button type="button" data-k="all">تعليم الكل كمقروء</button>' : '') +
      '<button type="button" data-k="close" aria-label="إغلاق">✕</button></div>' +
      '<div class="k-noti-list">' +
      (items.length ? items.map(function (n) {
        var t = TYPES[n.type] || TYPES.message;
        var un = !read.has(String(n.id));
        return '<button type="button" class="k-noti-item' + (un ? ' unread' : '') + '" data-id="' + esc(n.id) + '">' +
          '<span class="k-noti-ic">' + t.icon + '</span><span style="flex:1">' +
          '<h4>' + esc(n.title) + '</h4>' +
          (n.body ? '<p>' + esc(n.body) + '</p>' : '') +
          '<div class="k-noti-meta">' + esc(t.label) + (n.createdAt ? ' · ' + esc(fmtDate(n.createdAt)) : '') + '</div></span>' +
          (un ? '<span class="k-noti-dot"></span>' : '') + '</button>';
      }).join('') : '<div class="k-noti-empty">🔕<br>لا توجد رسائل أو تحديثات بعد.<br>ستظهر هنا رسائل الإدارة فور إرسالها.</div>') +
      '</div></div>';
    ov.addEventListener('click', function (e) { if (e.target === ov) closePanel(); });
    ov.querySelector('[data-k="close"]').addEventListener('click', closePanel);
    var all = ov.querySelector('[data-k="all"]');
    if (all) all.addEventListener('click', function () {
      items.forEach(function (n) { read.add(String(n.id)); });
      saveSet(READ_KEY, read); renderBadge(false); openPanel();
    });
    var en = ov.querySelector('[data-k="enable"]');
    if (en) en.addEventListener('click', function () {
      Notification.requestPermission().then(function () { openPanel(); });
    });
    Array.prototype.forEach.call(ov.querySelectorAll('.k-noti-item'), function (el) {
      el.addEventListener('click', function () {
        var n = items.filter(function (x) { return String(x.id) === el.getAttribute('data-id'); })[0];
        if (!n) return;
        read.add(String(n.id)); saveSet(READ_KEY, read); renderBadge(false);
        var u = safeUrl(n.url);
        if (u) { closePanel(); location.href = u; } else openPanel();
      });
    });
    document.body.appendChild(ov);
  }
  function closePanel() {
    var ov = document.getElementById('kashaNotiPanel');
    if (ov) ov.remove();
  }
  function notifyNew(fresh) {
    if (!fresh.length) return;
    renderBadge(true);
    if (('Notification' in window) && Notification.permission === 'granted') {
      fresh.slice(0, 3).forEach(function (n) {
        try {
          var nt = new Notification(n.title || 'Kasha', { body: n.body || '', icon: 'icon-192.png', tag: 'kasha-' + n.id });
          nt.onclick = function () { window.focus(); openPanel(); nt.close(); };
        } catch (e) {}
      });
    }
  }
  function apply(data) {
    var list = Array.isArray(data) ? data : (data && data.items) || [];
    items = list.filter(function (n) { return n && n.id && n.title; })
      .sort(function (a, b) { return new Date(b.createdAt || 0) - new Date(a.createdAt || 0); });
    var fresh = items.filter(function (n) { return !seen.has(String(n.id)); });
    items.forEach(function (n) { seen.add(String(n.id)); });
    saveSet(SEEN_KEY, seen);
    placeBell();
    if (!firstLoad) notifyNew(fresh); else renderBadge(false);
    firstLoad = false;
    if (document.getElementById('kashaNotiPanel')) openPanel();
  }
  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  }
  function load() {
    var bust = '?t=' + Date.now();
    fetchJson('data/notifications.json' + bust)
      .catch(function () {
        return fetchJson('https://raw.githubusercontent.com/akowdnet-beep/Ezz-ElDin-Kasha/main/data/notifications.json' + bust);
      })
      .then(apply)
      .catch(function () { placeBell(); renderBadge(false); });
  }
  placeBell();
  new MutationObserver(placeBell).observe(document.body, { childList: true, subtree: true });
  load();
  setInterval(load, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  window.KashaNotifications = { open: openPanel, refresh: load };
})();

/* Place the bell in Kasha's top header, beside theme/settings. */
(function () {
  var s = document.createElement('style');
  s.textContent = '.k-noti-sheet{background:var(--surface,#fff);color:var(--text,#111)}' +
    '.k-noti-item{background:var(--surface,#fff);border-color:var(--line,#e3e8e5)}' +
    '.k-noti-item.unread{background:var(--surface2,#eef7f2);border-color:var(--accent,#0a7d4f)}' +
    '.k-noti-head button{background:var(--surface2,#eef3f1)}';
  document.head.appendChild(s);
  function place() {
    var hdr = document.querySelector('.hdr');
    var bell = document.getElementById('kashaBell');
    if (!hdr || !bell || bell.parentNode === hdr) return;
    bell.className = 'ib kasha-bell';
    var theme = document.getElementById('btnTheme');
    if (theme && theme.parentNode === hdr) hdr.insertBefore(bell, theme);
    else hdr.appendChild(bell);
  }
  place();
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
})();
