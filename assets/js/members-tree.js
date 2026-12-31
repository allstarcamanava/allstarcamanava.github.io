/*
 * Members Area navigation pane (Members Drive and Responses dashboard)
 *
 * - The arrows next to "Members Drive", "Share photos" and
 *   "Responses dashboard" open and close those sections: the
 *   member's folders, the photo albums, and the forms.
 * - Inside Members Drive, each folder has an arrow that opens it to
 *   show its subfolders, like the folder list in Google Drive.
 *   Subfolders are read when a folder is first opened, from
 *   /members/google/drive?tree=FOLDERID.
 * - What is open is remembered while the browser tab stays open,
 *   and the folder being shown is opened up to and highlighted.
 */
(function () {
  "use strict";

  var tree = document.getElementById("maTree");
  if (!tree) return;

  var FOLDER_URL = "/members/google/drive";
  var CACHE_MS = 5 * 60 * 1000;

  /* ---------- Remembering (this browser tab only) ---------- */

  function load(key, fallback) {
    try {
      var v = JSON.parse(sessionStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function save(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var openSet = {};
  load("maTreeOpen", []).forEach(function (id) { openSet[id] = true; });
  var parents = load("maTreeParents", {});

  var current = tree.getAttribute("data-current") || "";
  var parent = tree.getAttribute("data-parent") || "";

  // Remember where this folder sits, then open the whole path to it.
  if (current && parent) { parents[current] = parent; save("maTreeParents", parents); }
  (tree.getAttribute("data-open") || "").split(",").forEach(function (id) { if (id) openSet[id] = true; });
  var seen = {};
  for (var id = current; id && !seen[id]; id = parents[id]) { seen[id] = true; openSet[id] = true; }

  function saveOpen() { save("maTreeOpen", Object.keys(openSet)); }

  /* ---------- Reading subfolders ---------- */

  function getFolders(id, done) {
    var key = "maTreeKids:" + id;
    var cached = load(key, null);
    if (cached && Date.now() - cached.t < CACHE_MS) { done(null, cached.folders); return; }

    fetch(FOLDER_URL + "?tree=" + encodeURIComponent(id), { credentials: "same-origin" })
      .then(function (r) { return r.text(); })
      .then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!data || !data.ok || !Array.isArray(data.folders)) throw new Error("tree");
        data.folders.forEach(function (f) { if (id !== "roots") parents[f.id] = id; });
        if (id !== "roots") save("maTreeParents", parents);
        save(key, { t: Date.now(), folders: data.folders });
        done(null, data.folders);
      })
      .catch(function () { done(true); });
  }

  /* ---------- Drawing folders ---------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function nodeHtml(f) {
    return '<li class="ma-node" data-id="' + esc(f.id) + '">' +
      '<div class="ma-node-row' + (String(f.id) === current ? " is-current" : "") + '">' +
      '<button type="button" class="ma-caret" aria-expanded="false" aria-label="Show subfolders"></button>' +
      '<a href="' + FOLDER_URL + "?folder=" + encodeURIComponent(f.id) + '" title="' + esc(f.name) + '">' +
      '<span class="ma-fold" aria-hidden="true">📁</span><span class="ma-name">' + esc(f.name) + "</span></a>" +
      '</div><ul class="ma-children" hidden></ul></li>';
  }

  function setDepth(list, depth) {
    Array.prototype.forEach.call(list.children, function (li) {
      var row = li.querySelector(".ma-node-row");
      if (row) row.style.setProperty("--depth", depth);
    });
  }

  function depthOf(li) {
    var d = 0;
    for (var el = li.parentElement; el && el !== tree; el = el.parentElement) {
      if (el.classList.contains("ma-children")) d++;
    }
    return d;
  }

  function fillList(list, folders, depth) {
    if (!folders.length) return false;
    list.innerHTML = folders.map(nodeHtml).join("");
    setDepth(list, depth);
    Array.prototype.forEach.call(list.children, function (li) {
      if (openSet[li.getAttribute("data-id")]) openNode(li, true);
    });
    return true;
  }

  /* ---------- Opening and closing folders ---------- */

  function openNode(li, quiet) {
    var caret = li.querySelector(":scope > .ma-node-row > .ma-caret");
    var kids = li.querySelector(":scope > .ma-children");
    var id = li.getAttribute("data-id");
    if (!caret || !kids) return;

    caret.setAttribute("aria-expanded", "true");
    caret.setAttribute("aria-label", "Hide subfolders");
    openSet[id] = true;
    if (!quiet) saveOpen();

    if (li.getAttribute("data-loaded")) { kids.hidden = false; return; }

    caret.classList.add("is-loading");
    getFolders(id, function (err, folders) {
      caret.classList.remove("is-loading");
      if (err) {
        kids.innerHTML = '<li class="ma-tree-note" style="--depth:' + (depthOf(li) + 1) + '">Couldn’t load. Try again.</li>';
        kids.hidden = false;
        caret.setAttribute("aria-expanded", "false");
        delete openSet[id];
        return;
      }
      li.setAttribute("data-loaded", "1");
      if (!fillList(kids, folders, depthOf(li) + 1)) {
        caret.classList.add("is-leaf"); // no subfolders: no arrow, like Google Drive
        caret.setAttribute("aria-hidden", "true");
        caret.tabIndex = -1;
        return;
      }
      kids.hidden = caret.getAttribute("aria-expanded") !== "true";
    });
  }

  function closeNode(li) {
    var caret = li.querySelector(":scope > .ma-node-row > .ma-caret");
    var kids = li.querySelector(":scope > .ma-children");
    caret.setAttribute("aria-expanded", "false");
    caret.setAttribute("aria-label", "Show subfolders");
    if (kids) kids.hidden = true;
    delete openSet[li.getAttribute("data-id")];
    saveOpen();
  }

  tree.addEventListener("click", function (e) {
    var caret = e.target.closest(".ma-caret");
    if (!caret || !tree.contains(caret) || caret.classList.contains("is-leaf")) return;
    var li = caret.closest(".ma-node");
    if (caret.getAttribute("aria-expanded") === "true") closeNode(li);
    else openNode(li);
  });

  /* ---------- The member's folders ---------- */

  var rootsReady = false;

  function showRoots() {
    if (rootsReady) return;
    rootsReady = true;

    if (!tree.getAttribute("data-lazy")) {
      setDepth(tree, 0);
      Array.prototype.forEach.call(tree.children, function (li) {
        if (openSet[li.getAttribute("data-id")]) openNode(li, true);
      });
      return;
    }

    tree.innerHTML = '<li class="ma-tree-note">Loading folders…</li>';
    getFolders("roots", function (err, folders) {
      if (err) { tree.innerHTML = '<li class="ma-tree-note">Couldn’t load your folders.</li>'; rootsReady = false; return; }
      if (!fillList(tree, folders, 0)) tree.innerHTML = '<li class="ma-tree-note">No folders yet.</li>';
    });
  }

  /* ---------- Albums (Share photos) and forms (Responses dashboard) ---------- */

  var FORM_NAMES = { membership: "Membership applications", partners: "Partners & ads" };

  function fillSublist(list) {
    if (!list || list.getAttribute("data-state")) return;
    var kind = list.getAttribute("data-kind");
    var src = list.getAttribute("data-src");
    var key = "maSub:" + kind;
    list.setAttribute("data-state", "loading");

    function draw(items) {
      list.setAttribute("data-state", "done");
      if (!items.length) {
        list.innerHTML = '<li class="ma-tree-note">' + (kind === "photos" ? "No albums yet." : "No forms yet.") + "</li>";
        return;
      }
      var here = new URLSearchParams(location.search).get("open");
      list.innerHTML = items.map(function (it) {
        return '<li><a class="ma-subitem' + (here && it.id === here && location.pathname === "/members/photos" ? " is-current" : "") +
          '" href="' + esc(it.href) + '" title="' + esc(it.name) + '"><span class="ma-subname">' + esc(it.name) +
          '</span><span class="db-count">' + esc(it.count) + "</span></a></li>";
      }).join("");
    }

    var cached = load(key, null);
    if (cached && Date.now() - cached.t < CACHE_MS) { draw(cached.items); return; }

    list.innerHTML = '<li class="ma-tree-note">Loading…</li>';
    fetch(src, { credentials: "same-origin" })
      .then(function (r) { return r.text(); })
      .then(function (text) {
        var d; try { d = JSON.parse(text); } catch (e) { d = null; }
        if (!d || !d.ok) throw new Error("list");
        var items = kind === "photos"
          ? (d.albums || []).map(function (a) { return { id: a.id, name: a.name, count: a.count || 0, href: "/members/photos?open=" + encodeURIComponent(a.id) }; })
              .concat(d.loose ? [{ id: "root", name: "Not in an album", count: d.loose, href: "/members/photos?open=root" }] : [])
          : (d.forms || []).map(function (f) { return { id: f.key, name: FORM_NAMES[f.key] || f.label || f.title || "Form", count: f.error ? "!" : (f.responses || []).length, href: "/members/dashboard#tab=" + encodeURIComponent(f.key) }; });
        save(key, { t: Date.now(), items: items });
        draw(items);
      })
      .catch(function () {
        list.removeAttribute("data-state");
        list.innerHTML = '<li class="ma-tree-note">Couldn’t load. Close and open to try again.</li>';
      });
  }

  /* ---------- Sections (Members Drive, Share photos, Responses dashboard) ---------- */

  var sectState = load("maSections", {});

  Array.prototype.forEach.call(document.querySelectorAll(".ma-sect"), function (sect) {
    var name = sect.getAttribute("data-sect");
    var caret = sect.querySelector(":scope > .ma-sect-row > .ma-caret");
    if (!caret) return;

    function set(open) {
      sect.classList.toggle("is-open", open);
      caret.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && name === "drive") showRoots();
      if (open) fillSublist(sect.querySelector(":scope > .ma-sublist"));
    }

    // The section you're on starts open; others as you left them.
    set(sect.classList.contains("is-active") ? true : !!sectState[name]);

    caret.addEventListener("click", function () {
      var open = !sect.classList.contains("is-open");
      set(open);
      sectState[name] = open;
      save("maSections", sectState);
    });
  });
})();
