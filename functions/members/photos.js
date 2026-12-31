/*
 * ========================================
 * Share Photos  (/members/photos)
 *
 * Any member signed in with Google can drop pictures here
 * to share them with the club. They are saved into the
 * club's shared photos folder in Google Drive, in an album
 * (subfolder) the member names, through the club's
 * "Members Drive reader (website)" Apps Script. The page
 * also shows the pictures already shared, album by album.
 *
 *   /members/photos              the page
 *   /members/photos?data=1       the albums (JSON)
 *   /members/photos?album=ID     the pictures in an album (JSON;
 *                                "root" = not in an album)
 *   /members/photos?thumb=ID     a picture preview (&size=400 or 1600)
 *   POST /members/photos         add one picture
 *                                {album, name, mime, data (base64)}
 * ========================================
 */

import { appFrame, sitePage } from "./_shell.js";

const MAX_BYTES = 25 * 1024 * 1024; // per picture

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const session = await verifyMemberSession(getCookie(request, "member_session"), env);
  const email = session && session.google_email
    ? String(session.google_email).trim().toLowerCase()
    : "";

  const officer = !!email && String(env.DASHBOARD_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .includes(email);

  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });

  if (!email) {
    if (request.method !== "GET" || url.search) {
      return json({ ok: false, error: "signin" });
    }
    return sitePage(env, request, {
      title: "Share photos",
      status: 401,
      body: appFrame({
        heading: "Share Photos",
        active: "photos",
        status: "Google sign-in needed",
        ok: false,
        content: `<section class="db-group">
          <h2 class="db-group-head">Sign in with Google</h2>
          <div class="db-group-body">
            <p class="ma-text">Please sign in with your Google account to share photos with the club.</p>
            <p><a class="db-btn" href="/members/google/login">Sign in with Google</a></p>
          </div>
        </section>`,
      }),
    });
  }

  /* ---------- Add one picture ---------- */

  if (request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "origin" }, 403);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BYTES * 1.4 + 4096) {
      return json({ ok: false, error: "size" });
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "body" });
    }

    const mime = String(body.mime || "");
    const data = String(body.data || "");
    if (!/^image\//.test(mime)) return json({ ok: false, error: "type" });
    if (!data || data.length > MAX_BYTES * 1.4) return json({ ok: false, error: "size" });

    const result = await clubReader(env, {
      action: "photoUpload",
      album: String(body.album || "").slice(0, 80),
      name: String(body.name || "").slice(0, 120),
      mime,
      data,
      by: email,
    });
    return json(result);
  }

  /* ---------- A picture preview ---------- */

  const thumb = url.searchParams.get("thumb");
  if (thumb) {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(thumb)) return new Response("Not found", { status: 404 });
    const size = url.searchParams.get("size") === "1600" ? 1600 : 400;
    const result = await clubReader(env, { action: "photoThumb", id: thumb, size });
    if (!result.ok || !result.data) {
      return new Response("Not available", { status: 404, headers: { "Cache-Control": "private, no-store" } });
    }
    const bytes = Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        "Content-Type": /^image\//.test(result.mime) ? result.mime : "image/jpeg",
        "Cache-Control": "private, max-age=86400",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  /* ---------- Albums and pictures ---------- */

  if (url.searchParams.get("data")) {
    return json(await clubReader(env, { action: "photoList" }));
  }

  const album = url.searchParams.get("album");
  if (album) {
    if (album !== "root" && !/^[A-Za-z0-9_-]{10,}$/.test(album)) return json({ ok: false, error: "outside" });
    return json(await clubReader(env, { action: "photoAlbum", album: album === "root" ? "" : album }));
  }

  /* ---------- The page ---------- */

  return sitePage(env, request, {
    title: "Share photos",
    body: appFrame({
      heading: "Share Photos",
      active: "photos",
      email,
      officer,
      toolbar: `<span class="db-sep"></span>
        <button type="button" class="db-tool" id="phRefresh" title="Refresh">↻ <span>Refresh</span></button>
        <a class="db-tool" id="phDrive" href="#" target="_blank" rel="noopener" hidden>▦ <span>Open in Google Drive</span></a>`,
      content: PHOTOS_HTML,
      status: "Ready",
    }) + PHOTOS_SCRIPT,
  });
}

/* ========================================
   Page
   ======================================== */

const PHOTOS_HTML = `
<form class="db-group ph-drop" id="phForm">
  <h2 class="db-group-head">Share your photos with the club</h2>
  <div class="db-group-body">
    <div class="ph-fields">
      <label class="ph-field">
        <span>Album or event name</span>
        <input type="text" id="phAlbum" list="phAlbums" maxlength="80" placeholder="e.g. Induction Night 2027" autocomplete="off" required>
        <datalist id="phAlbums"></datalist>
        <small>Photos with the same album name are kept together.</small>
      </label>
    </div>

    <label class="ph-zone" id="phZone">
      <input type="file" id="phFiles" accept="image/*" multiple>
      <span class="ph-zone-ico" aria-hidden="true">📷</span>
      <strong>Drop pictures here, or click to choose</strong>
      <span class="ph-zone-sub">On a phone, tap to pick from your photos. Up to 25 MB per picture.</span>
    </label>

    <ul class="ph-queue" id="phQueue" aria-live="polite"></ul>

    <div class="ph-actions">
      <span class="ph-msg" id="phMsg" role="status"></span>
      <button type="button" class="db-btn db-btn-ghost" id="phClear" hidden>Clear list</button>
      <button type="submit" class="db-btn" id="phGo" disabled>Upload</button>
    </div>
  </div>
</form>

<section class="db-group">
  <h2 class="db-group-head">Shared photos <span id="phCount"></span></h2>
  <div class="db-group-body">
    <div class="ph-albums" id="phAlbumList"><div class="db-loading"><span class="db-spin"></span> Loading albums…</div></div>
    <div class="ph-grid" id="phGrid"></div>
  </div>
</section>

<div class="ph-view" id="phView" hidden>
  <button type="button" class="ph-view-close" id="phViewClose" aria-label="Close">✕</button>
  <button type="button" class="ph-view-nav ph-prev" id="phPrev" aria-label="Previous picture">‹</button>
  <figure>
    <img id="phViewImg" alt="">
    <figcaption id="phViewCap"></figcaption>
  </figure>
  <button type="button" class="ph-view-nav ph-next" id="phNext" aria-label="Next picture">›</button>
</div>
`;

const PHOTOS_SCRIPT = `
<script>
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function getJSON(u) { return fetch(u, { credentials: "same-origin" }).then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t); } catch (e) { return { ok: false, error: "server" }; } }); }
  function status(text, ok) { $("dbUpdated").textContent = text; $("dbLight").className = "db-status-light " + (ok === false ? "is-bad" : "is-ok"); }
  function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
  function fmtDate(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
  var MAX = 25 * 1024 * 1024;

  /* ---------- Choosing pictures ---------- */

  var queue = [];

  function addFiles(list) {
    Array.prototype.forEach.call(list, function (f) {
      var item = { file: f, state: "ready", note: "" };
      if (!/^image\\//.test(f.type)) { item.state = "bad"; item.note = "Not a picture"; }
      else if (f.size > MAX) { item.state = "bad"; item.note = "Over 25 MB"; }
      queue.push(item);
    });
    drawQueue();
  }

  function drawQueue() {
    $("phQueue").innerHTML = queue.map(function (q, i) {
      var url = q.preview || (q.preview = (q.state !== "bad" ? URL.createObjectURL(q.file) : ""));
      return '<li class="ph-q is-' + q.state + '">' +
        (url ? '<img src="' + url + '" alt="">' : '<span class="ph-q-ph">🖼</span>') +
        '<span class="ph-q-name" title="' + esc(q.file.name) + '">' + esc(q.file.name) + '</span>' +
        '<span class="ph-q-size">' + fmtSize(q.file.size) + '</span>' +
        '<span class="ph-q-state">' + esc(q.note || ({ ready: "Ready", sending: "Uploading…", done: "Shared ✓", bad: "", failed: "Didn’t upload" })[q.state]) + '</span>' +
        (q.state === "ready" || q.state === "bad" || q.state === "failed" ? '<button type="button" class="ph-q-x" data-i="' + i + '" aria-label="Remove">✕</button>' : '') +
        '</li>';
    }).join("");
    var waiting = queue.filter(function (q) { return q.state === "ready" || q.state === "failed"; }).length;
    $("phGo").disabled = !waiting || busy;
    $("phGo").textContent = waiting ? "Upload " + waiting + (waiting === 1 ? " picture" : " pictures") : "Upload";
    $("phClear").hidden = !queue.length || busy;
  }

  $("phFiles").addEventListener("change", function () { addFiles(this.files); this.value = ""; });
  $("phQueue").addEventListener("click", function (e) {
    var b = e.target.closest(".ph-q-x"); if (!b) return;
    queue.splice(Number(b.getAttribute("data-i")), 1); drawQueue();
  });
  $("phClear").addEventListener("click", function () { queue = []; $("phMsg").textContent = ""; drawQueue(); });

  var zone = $("phZone");
  ["dragenter", "dragover"].forEach(function (t) { zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { zone.addEventListener(t, function (e) { e.preventDefault(); zone.classList.remove("is-over"); }); });
  zone.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });

  /* ---------- Uploading, one picture at a time ---------- */

  var busy = false;

  function readBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  $("phForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var album = $("phAlbum").value.trim();
    if (!album) { $("phAlbum").focus(); $("phMsg").textContent = "Please type an album or event name first."; return; }
    var todo = queue.filter(function (q) { return q.state === "ready" || q.state === "failed"; });
    if (!todo.length || busy) return;
    busy = true; drawQueue();
    var done = 0, failed = 0;
    status("Uploading pictures…");

    todo.reduce(function (p, q) {
      return p.then(function () {
        q.state = "sending"; q.note = ""; drawQueue();
        $("phMsg").textContent = "Uploading " + (done + failed + 1) + " of " + todo.length + "…";
        return readBase64(q.file).then(function (data) {
          return fetch(location.pathname, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ album: album, name: q.file.name, mime: q.file.type, data: data })
          }).then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t); } catch (e) { return { ok: false }; } });
        }).then(function (res) {
          if (res && res.ok) { q.state = "done"; done++; }
          else { q.state = "failed"; q.note = res && res.error === "size" ? "Too large" : res && res.error === "type" ? "Not a picture" : "Didn’t upload"; failed++; }
        }).catch(function () { q.state = "failed"; q.note = "Didn’t upload"; failed++; })
          .then(drawQueue);
      });
    }, Promise.resolve()).then(function () {
      busy = false; drawQueue();
      $("phMsg").textContent = failed
        ? done + " shared, " + failed + " didn’t upload. Click Upload to try those again."
        : "Thank you! " + done + (done === 1 ? " picture was" : " pictures were") + " added to “" + album + "”.";
      status(failed ? "Some pictures didn’t upload" : "Pictures shared", !failed);
      loadAlbums(album);
    });
  });

  /* ---------- Shared photos ---------- */

  var state = { albums: [], loose: 0, current: null, photos: [] };

  function loadAlbums(openName) {
    getJSON(location.pathname + "?data=1").then(function (d) {
      if (!d.ok) {
        $("phAlbumList").innerHTML = '<div class="db-none">The shared photos can’t be shown right now. Please try again in a few minutes.</div>';
        status("Couldn’t load the shared photos", false); return;
      }
      state.albums = d.albums || []; state.loose = d.loose || 0;
      if (d.url) { $("phDrive").href = d.url; $("phDrive").hidden = false; }
      $("phAlbums").innerHTML = state.albums.map(function (a) { return '<option value="' + esc(a.name) + '">'; }).join("");
      var total = state.albums.reduce(function (s, a) { return s + (a.count || 0); }, state.loose);
      $("phCount").textContent = "(" + total + (total === 1 ? " picture" : " pictures") + ")";
      var list = state.albums.slice();
      if (state.loose) list.push({ id: "root", name: "Not in an album", count: state.loose });
      if (!list.length) { $("phAlbumList").innerHTML = '<div class="db-none">No photos yet. Be the first to share!</div>'; $("phGrid").innerHTML = ""; status("Ready"); return; }
      var open = null;
      if (openName) list.forEach(function (a) { if (a.name.toLowerCase() === String(openName).toLowerCase()) open = a.id; });
      if (!open && !state.current) {
        // An album picked in the navigation pane (?open=ID)
        var wanted = new URLSearchParams(location.search).get("open");
        if (wanted && list.some(function (a) { return a.id === wanted; })) open = wanted;
      }
      if (!open) open = state.current && list.some(function (a) { return a.id === state.current; }) ? state.current : list[0].id;
      syncNav(list);
      $("phAlbumList").innerHTML = list.map(function (a) {
        return '<button type="button" class="ph-album' + (a.id === open ? ' is-active' : '') + '" data-id="' + esc(a.id) + '">' +
          '<span class="ph-album-ico" aria-hidden="true">🗀</span><span class="ph-album-name">' + esc(a.name) + '</span><span class="db-count">' + (a.count || 0) + '</span></button>';
      }).join("");
      showAlbum(open);
    });
  }

  /* The album list under "Share photos" in the navigation pane */
  function syncNav(list) {
    var nav = document.querySelector('.ma-sect[data-sect="photos"] > .ma-sublist');
    var items = list.map(function (a) { return { id: a.id, name: a.name, count: a.count || 0, href: location.pathname + "?open=" + encodeURIComponent(a.id) }; });
    try { sessionStorage.setItem("maSub:photos", JSON.stringify({ t: Date.now(), items: items })); } catch (e) {}
    if (!nav) return;
    nav.setAttribute("data-state", "done");
    nav.innerHTML = items.map(function (it) {
      return '<li><a class="ma-subitem" data-id="' + esc(it.id) + '" href="' + esc(it.href) + '" title="' + esc(it.name) + '"><span class="ma-subname">' + esc(it.name) + '</span><span class="db-count">' + it.count + '</span></a></li>';
    }).join("");
  }

  function showAlbum(id) {
    state.current = id;
    Array.prototype.forEach.call(document.querySelectorAll('.ma-sect[data-sect="photos"] .ma-subitem'), function (a) {
      a.classList.toggle("is-current", a.getAttribute("href").split("open=")[1] === encodeURIComponent(id));
    });
    try { history.replaceState(null, "", location.pathname + "?open=" + encodeURIComponent(id)); } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll(".ph-album"), function (b) { b.classList.toggle("is-active", b.getAttribute("data-id") === id); });
    $("phGrid").innerHTML = '<div class="db-loading"><span class="db-spin"></span> Loading pictures…</div>';
    getJSON(location.pathname + "?album=" + encodeURIComponent(id)).then(function (d) {
      if (state.current !== id) return;
      if (!d.ok) { $("phGrid").innerHTML = '<div class="db-none">This album can’t be shown right now.</div>'; return; }
      state.photos = d.photos || [];
      if (!state.photos.length) { $("phGrid").innerHTML = '<div class="db-none">No pictures in this album yet.</div>'; return; }
      $("phGrid").innerHTML = state.photos.map(function (p, i) {
        return '<button type="button" class="ph-tile" data-i="' + i + '" title="' + esc(p.name) + '">' +
          '<img loading="lazy" src="' + location.pathname + '?thumb=' + encodeURIComponent(p.id) + '" alt="' + esc(p.name) + '">' +
          '</button>';
      }).join("");
      status("Ready · " + state.photos.length + (state.photos.length === 1 ? " picture" : " pictures") + " in this album");
    });
  }

  $("phAlbumList").addEventListener("click", function (e) {
    var b = e.target.closest(".ph-album"); if (b) showAlbum(b.getAttribute("data-id"));
  });
  $("phRefresh").addEventListener("click", function () { loadAlbums(); });

  /* ---------- Viewing a picture ---------- */

  var at = 0;
  function view(i) {
    var p = state.photos[i]; if (!p) return;
    at = i;
    $("phViewImg").src = location.pathname + "?thumb=" + encodeURIComponent(p.id) + "&size=1600";
    $("phViewImg").alt = p.name;
    var by = String(p.by || "").replace(/^Shared by /, "").replace(/ through the website on .*$/, "");
    $("phViewCap").innerHTML = esc(p.name) + '<br><small>' + (by ? "Shared by " + esc(by) + " · " : "") + esc(fmtDate(p.time)) +
      ' · <a href="' + esc(p.url) + '" target="_blank" rel="noopener">Open in Google Drive ↗</a></small>';
    $("phView").hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeView() { $("phView").hidden = true; $("phViewImg").src = ""; document.body.style.overflow = ""; }
  $("phGrid").addEventListener("click", function (e) { var t = e.target.closest(".ph-tile"); if (t) view(Number(t.getAttribute("data-i"))); });
  $("phViewClose").addEventListener("click", closeView);
  $("phPrev").addEventListener("click", function () { view((at - 1 + state.photos.length) % state.photos.length); });
  $("phNext").addEventListener("click", function () { view((at + 1) % state.photos.length); });
  $("phView").addEventListener("click", function (e) { if (e.target === this) closeView(); });
  document.addEventListener("keydown", function (e) {
    if ($("phView").hidden) return;
    if (e.key === "Escape") closeView();
    if (e.key === "ArrowLeft") $("phPrev").click();
    if (e.key === "ArrowRight") $("phNext").click();
  });

  drawQueue();
  loadAlbums();
})();
</script>
`;

/* ========================================
   Helpers (same as the Responses dashboard)
   ======================================== */

async function clubReader(env, payload) {
  const missing = ["CLUB_DRIVE_KEY"].filter((name) => !String(env[name] || "").trim());
  if (missing.length) {
    return { ok: false, error: "notConfigured: missing " + missing.join(" and ") };
  }

  try {
    const response = await fetch(clubDriveUrl(env), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...payload, key: String(env.CLUB_DRIVE_KEY).trim() }),
      redirect: "follow",
    });

    if (!response.ok) {
      return { ok: false, error: "http" + response.status };
    }

    return await response.json();
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const cookie of header.split(";")) {
    const [key, ...value] = cookie.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

async function verifyMemberSession(cookie, env) {
  if (!cookie || !env.MEMBER_PASSWORD) return null;
  const parts = cookie.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.MEMBER_PASSWORD),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(signature),
      new TextEncoder().encode(payload)
    );
    if (!ok) return null;
    const session = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload)));
    if (!session || !session.exp || Date.now() >= Number(session.exp) || session.username !== env.MEMBER_USERNAME) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function base64UrlDecode(value) {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function clubDriveUrl(env) {
  return String(env.CLUB_DRIVE_URL || "").trim() ||
    "https://script.google.com/macros/s/AKfycbwXntYuD4sdywema76u6XFOZDYdz-ly7sCDw0Bruk18MiHlwJDt6ezy04ipF7XnYzEr/exec";
}
