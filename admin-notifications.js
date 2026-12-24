/* Kasha admin: send messages / updates to the bell at the top of the app. */
(function () {
  'use strict';
  var PATH = 'data/notifications.json';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cfg() {
    try {
      return JSON.parse(sessionStorage.getItem('kasha_gh') || localStorage.getItem('kasha_gh') || 'null');
    } catch (e) { return null; }
  }
  function b64encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function b64decode(b64) {
    var bin = atob(String(b64 || '').replace(/\s/g, ''));
    var bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); });
    return new TextDecoder().decode(bytes);
  }
  function gh(path, opts) {
    var c = cfg();
    if (!c || !c.token) return Promise.reject(new Error('اربط GitHub أولًا من الإعدادات ⚙️'));
    opts = opts || {};
    opts.headers = Object.assign({
      Authorization: 'Bearer ' + c.token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, opts.headers || {});
    return fetch('https://api.github.com/repos/' + c.owner + '/' + c.repo + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.message || ('GitHub ' + r.status));
        return j;
      });
    });
  }
  function readFile() {
    var c = cfg() || {};
    return gh('/contents/' + PATH + '?ref=' + encodeURIComponent(c.branch || 'main'))
      .then(function (j) {
        var data = JSON.parse(b64decode(j.content) || '{"items":[]}');
        return { sha: j.sha, items: Array.isArray(data) ? data : (data.items || []) };
      })
      .catch(function (e) {
        if (/not found/i.test(e.message)) return { sha: null, items: [] };
        throw e;
      });
  }
  function writeFile(items, sha, message) {
    var c = cfg() || {};
    var body = {
      message: message,
      branch: c.branch || 'main',
      content: b64encode(JSON.stringify({ items: items.slice(0, 100) }, null, 2) + '\n')
    };
    if (sha) body.sha = sha;
    return gh('/contents/' + PATH, { method: 'PUT', body: JSON.stringify(body) });
  }
  function mount() {
    var sec = document.querySelector('[data-sec="notify"]');
    if (!sec || document.getElementById('kashaAdminNoti')) return;
    var box = document.createElement('div');
    box.id = 'kashaAdminNoti';
    box.innerHTML =
      '<hr style="border:0;border-top:1px solid var(--line,#e3e8e5);margin:18px 0">' +
      '<h3 style="margin:0 0 4px">📨 رسائل الإدارة والتحديثات</h3>' +
      '<p class="muted" style="margin:0 0 12px">اكتب الرسالة واضغط إرسال، وستظهر لكل المستخدمين في الجرس 🔔 أعلى التطبيق.</p>' +
      '<label class="fld"><span>النوع</span><select id="knType">' +
      '<option value="message">✉️ رسالة الإدارة</option>' +
      '<option value="update">✨ تحديث</option>' +
      '<option value="announcement">📣 إعلان</option></select></label>' +
      '<label class="fld"><span>العنوان</span><input id="knTitle" maxlength="120" placeholder="مثال: محاضرة جديدة اليوم"></label>' +
      '<label class="fld"><span>نص الرسالة</span><textarea id="knBody" rows="3" maxlength="600" placeholder="اكتب تفاصيل الرسالة أو التحديث…"></textarea></label>' +
      '<label class="fld"><span>رابط عند الضغط (اختياري)</span><input id="knUrl" dir="ltr" placeholder="https://…"></label>' +
      '<button type="button" class="btn primary" id="knSend" style="width:100%">📨 إرسال لكل المستخدمين</button>' +
      '<p id="knStatus" class="muted" style="min-height:1.4em;margin:8px 0"></p>' +
      '<h4 style="margin:10px 0 8px">المرسلة سابقًا</h4><div id="knList" class="muted">جارٍ التحميل…</div>';
    sec.appendChild(box);
    var status = box.querySelector('#knStatus');
    var listEl = box.querySelector('#knList');
    function render(items) {
      if (!items.length) { listEl.innerHTML = 'لا توجد إشعارات مرسلة بعد.'; return; }
      listEl.innerHTML = items.map(function (n) {
        var when = n.createdAt ? new Date(n.createdAt).toLocaleString('ar') : '';
        return '<div style="display:flex;gap:8px;align-items:flex-start;border:1px solid var(--line,#e3e8e5);border-radius:12px;padding:10px;margin-bottom:8px">' +
          '<div style="flex:1"><b>' + esc(n.title) + '</b>' +
          (n.body ? '<div>' + esc(n.body) + '</div>' : '') +
          '<small>' + esc(n.type || 'message') + (when ? ' · ' + esc(when) : '') + '</small></div>' +
          '<button type="button" class="btn" data-del="' + esc(n.id) + '" title="حذف">🗑️</button></div>';
      }).join('');
      Array.prototype.forEach.call(listEl.querySelectorAll('[data-del]'), function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm('حذف هذا الإشعار من عند كل المستخدمين؟')) return;
          btn.disabled = true; status.textContent = 'جارٍ الحذف…';
          readFile().then(function (f) {
            var next = f.items.filter(function (n) { return String(n.id) !== btn.getAttribute('data-del'); });
            return writeFile(next, f.sha, 'Delete admin notification').then(function () { return next; });
          }).then(function (next) {
            status.textContent = '✅ تم الحذف.'; render(next);
          }).catch(function (e) { status.textContent = '❌ ' + e.message; btn.disabled = false; });
        });
      });
    }
    function refresh() {
      fetch(PATH + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) { render(Array.isArray(d) ? d : (d.items || [])); })
        .catch(function () { listEl.textContent = 'تعذر تحميل القائمة.'; });
    }
    box.querySelector('#knSend').addEventListener('click', function () {
      var title = box.querySelector('#knTitle').value.trim();
      var bodyText = box.querySelector('#knBody').value.trim();
      var url = box.querySelector('#knUrl').value.trim();
      var type = box.querySelector('#knType').value;
      if (!title) { status.textContent = '⚠️ اكتب عنوان الرسالة أولًا.'; return; }
      if (url && !/^https?:\/\//i.test(url)) { status.textContent = '⚠️ الرابط يجب أن يبدأ بـ https://'; return; }
      var btn = this; btn.disabled = true; status.textContent = 'جارٍ الإرسال…';
      var item = {
        id: 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
        type: type, title: title, body: bodyText, url: url,
        createdAt: new Date().toISOString()
      };
      readFile().then(function (f) {
        var next = [item].concat(f.items);
        return writeFile(next, f.sha, 'Admin notification: ' + title).then(function () { return next; });
      }).then(function (next) {
        status.textContent = '✅ تم الإرسال! ستظهر في جرس 🔔 كل المستخدمين خلال دقيقة.';
        box.querySelector('#knTitle').value = '';
        box.querySelector('#knBody').value = '';
        box.querySelector('#knUrl').value = '';
        render(next);
      }).catch(function (e) {
        status.textContent = '❌ لم يتم الإرسال: ' + e.message;
      }).then(function () { btn.disabled = false; });
    });
    refresh();
  }
  mount();
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
})();
