/* Dungeon Legends — In-game Update Manager (زر التحديثات + ملاحظات التحديث + التنزيل)
 * يقارن إصدار اللعبة الحالي مع آخر Release على GitHub:
 *  - Android (APK): ينزّل عبر DownloadManager من خلال جسر AndroidUpdate ثم يفتح المثبّت.
 *  - متصفح/ويب: تنزيل مباشر بشريط تقدم حقيقي (fetch + ReadableStream) ثم حفظ الملف.
 * الحالة (hasUpdate / isDownloading / downloadProgress / patchNotes) محفوظة في localStorage.
 * Exposed as DL.Updates
 */
(function (root) {
  'use strict';

  var DL = root.DL = root.DL || {};
  var SAVE_KEY = 'dungeonLegends.updates.v1';
  var REPO_API = 'https://api.github.com/repos/ahmed1p7/dungeon-legends/releases/latest';

  /* Android WebView bridge (MainActivity.Bridge) */
  var AND = null;
  try { AND = (typeof window !== 'undefined' && window.AndroidUpdate) || null; } catch (e) { AND = null; }

  var state = {
    currentVersion: DL.VERSION || '3.4.0',
    latestVersion: null,
    hasUpdate: false,
    isDownloading: false,
    downloadProgress: 0,        // 0..100
    doneMb: 0,
    totalMb: 0,
    status: 'idle',             // idle | connecting | downloading | installing | done | error | uptodate
    statusText: '',
    patchNotes: [],
    apkUrl: null,
    lastChecked: 0,
    lastError: null
  };

  /* ---------------- storage ---------------- */
  function store() {
    try {
      if (typeof localStorage === 'undefined') return {};
      return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {};
    } catch (e) { return {}; }
  }
  function persist(d) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    } catch (e) {}
  }

  /* ---------------- versions ---------------- */
  function parseVersion(v) {
    v = String(v || '').trim().replace(/^v/i, '');
    var parts = v.split(/[.\-+_]/).map(function (x) { return parseInt(x, 10) || 0; });
    while (parts.length < 3) parts.push(0);
    return parts;
  }
  /* >0 if a newer than b */
  function compareVersions(a, b) {
    var A = parseVersion(a), B = parseVersion(b);
    for (var i = 0; i < 3; i++) {
      if (A[i] !== B[i]) return A[i] - B[i];
    }
    return 0;
  }

  /* ---------------- patch notes ---------------- */
  function parsePatchNotes(body) {
    if (!body || typeof body !== 'string') return [];
    return body.split('\n').map(function (s) { return s.trim(); })
      .filter(function (s) { return /^[-*•]/.test(s) || /^\d+\./.test(s); })
      .map(function (s) { return s.replace(/^[-*•]\s*/, '').replace(/^\d+\.\s*/, '').trim(); })
      .filter(function (s) { return s.length > 2; })
      .map(function (s) { return s.length > 140 ? s.slice(0, 137) + '…' : s; })
      .slice(0, 14);
  }

  /* ---------------- release fetch ---------------- */
  var fetchImpl = (typeof fetch === 'function') ? fetch.bind(root) : null;

  function applyRelease(j) {
    if (!j || !j.tag_name) return false;
    state.latestVersion = String(j.tag_name).replace(/^v/i, '').trim();
    var asset = null;
    (j.assets || []).forEach(function (a) {
      if (!asset && /\.apk$/i.test(a.name || '')) asset = a;
    });
    state.apkUrl = asset ? asset.browser_download_url : (j.html_url || null);
    state.totalMb = asset && asset.size ? Math.round(asset.size / 1048576 * 10) / 10 : 0;
    state.patchNotes = parsePatchNotes(j.body);
    state.hasUpdate = compareVersions(state.latestVersion, state.currentVersion) > 0;
    state.status = state.hasUpdate ? 'idle' : 'uptodate';
    state.lastChecked = Date.now();
    var d = store();
    d.latestVersion = state.latestVersion;
    d.notes = state.patchNotes;
    d.apkUrl = state.apkUrl;
    d.totalMb = state.totalMb;
    d.checkedAt = state.lastChecked;
    d.installedVersion = d.installedVersion || state.currentVersion;
    persist(d);
    refreshBadge();
    return true;
  }

  function check(cb) {
    /* cached release from a previous session → instant badge before network */
    var d = store();
    if (!state.latestVersion && d.latestVersion) {
      state.latestVersion = d.latestVersion;
      state.patchNotes = d.notes || [];
      state.apkUrl = d.apkUrl || null;
      state.totalMb = d.totalMb || 0;
      state.hasUpdate = compareVersions(state.latestVersion, state.currentVersion) > 0;
      if (state.hasUpdate) { state.status = 'idle'; refreshBadge(); }
    }
    if (!fetchImpl) { if (cb) cb(state); return; }
    fetchImpl(REPO_API, { headers: { 'Accept': 'application/vnd.github+json' } })
      .then(function (r) {
        if (!r || !r.ok) { state.lastError = 'HTTP ' + (r ? r.status : 'null'); return null; }
        return r.json();
      })
      .then(function (j) { if (j) applyRelease(j); if (cb) cb(state); })
      .catch(function (e) {
        state.lastError = String((e && e.message) || e);
        if (cb) cb(state);
      });
  }

  /* ---------------- Android: DownloadManager bridge ---------------- */
  var pollTimer = null;
  function pollNative() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (!state.isDownloading) { clearInterval(pollTimer); pollTimer = null; return; }
      var p = null;
      try { p = JSON.parse(AND.progress() || '{}'); } catch (e) { p = null; }
      if (!p) return;
      if (p.status === 'success') {
        state.isDownloading = false;
        state.downloadProgress = 100;
        state.doneMb = state.totalMb;
        state.status = 'installing';
        state.statusText = ''; // UI fills localized text
        clearInterval(pollTimer); pollTimer = null;
        refreshBadge();
      } else if (p.status === 'failed') {
        state.isDownloading = false;
        state.status = 'error';
        clearInterval(pollTimer); pollTimer = null;
      } else if (p.status === 'paused') {
        state.status = 'downloading';
        state.statusText = 'paused';
        if (p.total > 0) {
          state.downloadProgress = Math.min(100, Math.round(p.done * 100 / p.total));
          state.doneMb = Math.round(p.done / 1048576 * 10) / 10;
          state.totalMb = Math.round(p.total / 1048576 * 10) / 10;
        }
      } else { // running | pending
        state.status = p.status === 'pending' ? 'connecting' : 'downloading';
        state.statusText = '';
        if (p.total > 0) {
          state.downloadProgress = Math.min(100, Math.round(p.done * 100 / p.total));
          state.doneMb = Math.round(p.done / 1048576 * 10) / 10;
          state.totalMb = Math.round(p.total / 1048576 * 10) / 10;
        }
      }
    }, 400);
  }

  /* ---------------- Web: fetch + real progress + save ---------------- */
  function downloadWeb() {
    state.status = 'connecting';
    fetchImpl(state.apkUrl)
      .then(function (res) {
        if (!res || !res.ok || !res.body || !res.body.getReader) throw new Error('stream');
        state.status = 'downloading';
        var total = parseInt(res.headers.get('content-length') || '0', 10) || Math.round(state.totalMb * 1048576);
        var reader = res.body.getReader();
        var chunks = [], done = 0;
        function pump() {
          return reader.read().then(function (step) {
            if (step.done) {
              var blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
              try {
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'DungeonLegends-v' + (state.latestVersion || state.currentVersion) + '.apk';
                document.body.appendChild(a); a.click(); a.remove();
              } catch (e) {}
              state.downloadProgress = 100;
              state.doneMb = Math.round(done / 1048576 * 10) / 10;
              if (total) state.totalMb = Math.round(total / 1048576 * 10) / 10;
              state.isDownloading = false;
              state.status = 'installing';
              refreshBadge();
              return;
            }
            chunks.push(step.value);
            done += step.value.length || 0;
            state.status = 'downloading';
            if (total) {
              state.downloadProgress = Math.min(100, Math.round(done * 100 / total));
              state.doneMb = Math.round(done / 1048576 * 10) / 10;
              state.totalMb = Math.round(total / 1048576 * 10) / 10;
            }
            return pump();
          });
        }
        return pump();
      })
      .catch(function (e) {
        state.isDownloading = false;
        state.status = 'error';
        state.lastError = String((e && e.message) || e);
        /* fallback: let the browser / system downloader handle it */
        try { if (typeof window !== 'undefined' && window.open) window.open(state.apkUrl, '_blank'); } catch (e2) {}
      });
  }

  function download() {
    if (state.isDownloading || !state.hasUpdate || !state.apkUrl) return false;
    state.isDownloading = true;
    state.downloadProgress = 0;
    state.statusText = '';
    state.status = 'connecting';
    refreshBadge();
    if (AND && typeof AND.download === 'function' && typeof AND.progress === 'function') {
      var ok = false;
      try { ok = AND.download(state.apkUrl, state.latestVersion || '') === true; } catch (e) { ok = false; }
      if (ok) { pollNative(); return true; }
      state.isDownloading = false;
      state.status = 'error';
      return false;
    }
    if (fetchImpl) { downloadWeb(); return true; }
    state.isDownloading = false;
    state.status = 'error';
    return false;
  }

  /* "Apply & Restart": Android → open the APK installer; web → nothing to install */
  function applyUpdate() {
    if (AND && typeof AND.install === 'function') {
      state.status = 'installing';
      try { AND.install(); } catch (e) {}
      return 'installing';
    }
    /* web: file already saved — mark applied */
    var d = store();
    d.installedVersion = state.latestVersion || state.currentVersion;
    persist(d);
    state.hasUpdate = false;
    state.status = 'done';
    refreshBadge();
    return 'done';
  }

  /* ---------------- badge ---------------- */
  function refreshBadge() {
    try {
      if (typeof document === 'undefined') return;
      var btn = document.getElementById('sk-btn-updates');
      if (!btn) return;
      btn.classList.toggle('has-update', !!state.hasUpdate);
      var badge = document.getElementById('sk-upd-badge');
      if (badge) badge.style.display = state.hasUpdate ? 'block' : 'none';
    } catch (e) {}
  }

  /* ---------------- init ---------------- */
  function init() {
    /* inside the APK the native versionName is the source of truth */
    if (AND && typeof AND.installedVersion === 'function') {
      try {
        var v = AND.installedVersion();
        if (v) state.currentVersion = String(v).trim();
      } catch (e) {}
    }
    refreshBadge();
    check(null);
  }

  DL.Updates = {
    state: state,
    REPO_API: REPO_API,
    check: check,
    download: download,
    applyUpdate: applyUpdate,
    refreshBadge: refreshBadge,
    init: init,
    parseVersion: parseVersion,
    compareVersions: compareVersions,
    parsePatchNotes: parsePatchNotes,
    /* test hooks */
    _test: {
      applyRelease: applyRelease,
      setFetch: function (f) { fetchImpl = f; },
      setBridge: function (b) { AND = b; },
      store: store,
      persist: persist
    }
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = { DLUpdates: DL.Updates };
  }
})(typeof window !== 'undefined' ? window : globalThis);
