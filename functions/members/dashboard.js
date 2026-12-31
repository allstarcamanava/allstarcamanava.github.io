/*
 * ========================================
 * Responses Dashboard  (/members/dashboard)
 *
 * Lets the officers listed in the Cloudflare setting
 * DASHBOARD_EMAILS (comma-separated Google emails) see the
 * answers sent through the website's membership and
 * "Advertise with us" forms, with proof-of-payment pictures.
 *
 * The answers come from the club's Google Forms through the
 * club's "Members Drive reader (website)" Apps Script
 * (CLUB_DRIVE_URL + CLUB_DRIVE_KEY, the same settings the
 * Members Drive uses). Nothing is stored on the website.
 *
 *   /members/dashboard            the page
 *   /members/dashboard?data=1     the answers (JSON)
 *   /members/dashboard?proof=ID   a proof-of-payment picture
 * ========================================
 */

import { appFrame, navPane, sitePage } from "./_shell.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  /* ---------- Who is this? ---------- */

  const session = await verifyMemberSession(
    getCookie(request, "member_session"),
    env
  );

  const email =
    session && session.google_email
      ? String(session.google_email).trim().toLowerCase()
      : "";

  const admins = String(env.DASHBOARD_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (!email) {
    return sitePage(env, request, {
      title: "Sign in with Google",
      status: 401,
      body: appFrame({
        heading: "Responses Dashboard",
        active: "dashboard",
        status: "Google sign-in needed",
        ok: false,
        content: `<section class="db-group">
          <h2 class="db-group-head">Sign in with Google</h2>
          <div class="db-group-body">
            <p class="ma-text">Please sign in with your Google account to open the dashboard.</p>
            <p><a class="db-btn" href="/members/google/login">Sign in with Google</a></p>
          </div>
        </section>`,
      }),
    });
  }

  if (!admins.includes(email)) {
    return sitePage(env, request, {
      title: "Officers only",
      status: 403,
      body: appFrame({
        heading: "Responses Dashboard",
        active: "dashboard",
        email,
        status: "No access",
        ok: false,
        content: `<section class="db-group">
          <h2 class="db-group-head">Officers only</h2>
          <div class="db-group-body">
            <p class="ma-text">The responses dashboard is only for the club officers who look after
              membership and partners. If you need access, please ask the club administrator.</p>
            <p><a class="db-btn db-btn-ghost" href="/members/">Back to Members Area</a></p>
          </div>
        </section>`,
      }),
    });
  }

  const noStore = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };

  /* ---------- Add or remove a dashboard tab ---------- */

  if (request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) {
      return new Response("Not allowed.", { status: 403, headers: noStore });
    }

    let body = {};
    try { body = await request.json(); } catch {}

    const result =
      body.action === "add"
        ? await clubReader(env, { action: "addForm", url: String(body.url || ""), label: String(body.label || "") })
        : body.action === "remove"
          ? await clubReader(env, { action: "removeForm", formKey: String(body.key || "") })
          : { ok: false, error: "action" };

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...noStore, "Content-Type": "application/json; charset=utf-8" },
    });
  }

  /* ---------- Proof-of-payment picture ---------- */

  const proofId = url.searchParams.get("proof");

  if (proofId) {
    const result = await clubReader(env, { action: "file", id: proofId });

    if (!result.ok || !result.data) {
      return new Response("This file can't be shown.", {
        status: result.error === "outside" ? 403 : 404,
        headers: { ...noStore, "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const bytes = Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0));
    const safeName = String(result.name || "proof").replace(/[^\w .,()&'-]/g, "");

    return new Response(bytes, {
      headers: {
        ...noStore,
        "Content-Type": result.mime || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  /* ---------- The answers (JSON) ---------- */

  if (url.searchParams.get("data")) {
    const result = await clubReader(env, { action: "responses" });

    return new Response(
      JSON.stringify(
        result.ok
          ? { ok: true, forms: result.forms || [] }
          : { ok: false, error: result.error || "error" }
      ),
      {
        status: 200,
        headers: { ...noStore, "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }

  /* ---------- The page ---------- */

  return sitePage(env, request, {
    title: "Responses dashboard",
    body: DASHBOARD_HTML.replace("{{EMAIL}}", escapeHtml(email)),
    headers: noStore,
  });
}

/* ========================================
   Club Reader (Apps Script)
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

/* ========================================
   Dashboard Page
   ======================================== */

const DASHBOARD_HTML = `
<div class="db">

  <!-- Menu bar -->
  <div class="db-menubar">
    <a class="db-brand" href="/members/"><img src="/assets/Club_logo.png" alt="" width="18" height="18"> All Star CAMANAVA</a>
    <nav class="db-menu" aria-label="Members Area menu">
      <a href="/members/">Members Area</a>
      <a href="/">Website</a>
      <a href="/members/logout" class="is-logout">Log out</a>
    </nav>
    <span class="db-user" title="Signed in">👤 {{EMAIL}}</span>
  </div>

  <!-- Toolbar -->
  <div class="db-toolbar" role="toolbar" aria-label="Dashboard tools">
    <button type="button" class="db-tool db-tool-ok" id="dbRefresh" title="Refresh responses">✔</button>
    <div class="db-command">
      <input type="search" id="dbSearch" placeholder="Search name, email, phone…" aria-label="Search responses">
    </div>
    <span class="db-sep"></span>
    <button type="button" class="db-tool" id="dbRefresh2" title="Refresh">↻ <span>Refresh</span></button>
    <button type="button" class="db-tool" id="dbAddOpen" title="Add a Google Form">＋ <span>Add a form</span></button>
    <span class="db-sep"></span>
    <span class="db-links" id="dbLinks"></span>
  </div>

  <!-- Title bar -->
  <div class="db-titlebar">
    <h1>Responses Dashboard <span id="dbTitleForm"></span></h1>
    <span class="db-titlebar-note">Officers only</span>
  </div>

  <div class="db-frame">

    <!-- Navigation -->
    <aside class="db-nav" aria-label="Members Area">
      ${navPane({
        active: "dashboard",
        officer: true,
        tabs: `<nav class="db-tabs" role="tablist" id="dbTabs">
        <button type="button" role="tab" class="db-tab is-active" data-tab="membership" aria-selected="true">
          <span class="db-tab-name">Membership applications</span> <span class="db-count">–</span>
        </button>
        <button type="button" role="tab" class="db-tab" data-tab="partners" aria-selected="false">
          <span class="db-tab-name">Partners &amp; ads</span> <span class="db-count">–</span>
        </button>
      </nav>`,
      })}
    </aside>

    <!-- Work area -->
    <main class="db-work">

      <form class="db-add db-group" id="dbAdd" hidden>
        <h2 class="db-group-head">Add a Google Form</h2>
        <div class="db-group-body">
          <p>Open the form in Google Forms (signed in as the club account), copy the link from your browser's address bar (it ends in <strong>/edit</strong>) and paste it here. The form must belong to the club account, recallstarcamanava@gmail.com, or be shared with it as an editor.</p>
          <label>Form edit link
            <input type="url" id="dbAddUrl" placeholder="https://docs.google.com/forms/d/…/edit" required>
          </label>
          <label>Tab name <span class="db-small">(optional; the form's title is used if blank)</span>
            <input type="text" id="dbAddLabel" maxlength="60" placeholder="e.g. Spanish lessons">
          </label>
          <p class="db-add-msg" id="dbAddMsg" role="alert"></p>
          <div class="db-add-actions">
            <button type="button" class="db-btn db-btn-ghost" id="dbAddCancel">Cancel</button>
            <button type="submit" class="db-btn" id="dbAddGo">Add tab</button>
          </div>
        </div>
      </form>

      <section class="db-group">
        <h2 class="db-group-head">Overview</h2>
        <div class="db-group-body db-stats" id="dbStats" aria-live="polite"></div>
      </section>

      <section class="db-group">
        <h2 class="db-group-head">Selection</h2>
        <div class="db-group-body db-tools">
          <label class="db-field"><span>Show</span><select id="dbFilter" aria-label="Filter"></select></label>
          <button type="button" class="db-btn db-btn-ghost db-btn-sm" id="dbClear">Clear</button>
        </div>
      </section>

      <div class="db-body">
        <section class="db-group db-results">
          <h2 class="db-group-head">Responses <span id="dbShown"></span></h2>
          <div class="db-mailbar" id="dbMailbar">
            <span class="db-mailbar-ico" aria-hidden="true">✉</span>
            <button type="button" class="db-btn db-btn-sm" id="dbCopySome" disabled>Copy selected emails</button>
            <button type="button" class="db-btn db-btn-ghost db-btn-sm" id="dbCopyAll">Copy all emails</button>
            <button type="button" class="db-linkbtn" id="dbUncheck" hidden>Clear selection</button>
            <span class="db-mailbar-msg" id="dbMailMsg" role="status"></span>
          </div>
          <div class="db-grid-head"><label class="db-check" title="Select all shown"><input type="checkbox" id="dbCheckAll" aria-label="Select all shown responses"></label><span>Name</span><span>Contact</span><span>Details</span><span>Received</span></div>
          <div class="db-list" id="dbList">
            <div class="db-loading"><span class="db-spin"></span> Loading responses from Google Forms…</div>
          </div>
        </section>
        <aside class="db-detail db-group" id="dbDetail" aria-live="polite">
          <div class="db-empty-detail">Select a response to see all its answers.</div>
        </aside>
      </div>

    </main>
  </div>

  <!-- Status bar -->
  <footer class="db-status">
    <span class="db-status-light" id="dbLight"></span>
    <span id="dbUpdated">Loading…</span>
    <span class="db-status-right">allstarcamanava.org · Members Area</span>
  </footer>

</div>

<script>
(function () {
  var state = { forms: {}, order: [], tab: 'membership', q: '', filter: '', selected: null, checked: {} };
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ans(r, title) { return (r.answers && r.answers[title]) || ''; }
  function fmtDate(iso, withTime) {
    var d = new Date(iso);
    var opts = withTime ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', year: 'numeric' };
    return d.toLocaleString('en-US', opts);
  }
  function daysAgo(iso) { return (Date.now() - new Date(iso).getTime()) / 864e5; }
  function driveId(v) { var m = String(v || '').match(/\\/d\\/([A-Za-z0-9_-]{10,})/) || String(v || '').match(/[?&]id=([A-Za-z0-9_-]{10,})/); return m ? m[1] : ''; }
  function peso(v) { var m = String(v || '').match(/Php\\s*([\\d,]+)/i); return m ? Number(m[1].replace(/,/g, '')) : 0; }

  /* What each form shows in the list. */
  var VIEWS = {
    membership: {
      title: function (r) { return [ans(r, 'Title'), ans(r, 'First name'), ans(r, 'Middle name'), ans(r, 'Family name'), ans(r, 'Suffix')].filter(Boolean).join(' ') || 'Applicant'; },
      sub: function (r) { return [ans(r, 'Email') || ans(r, 'Email address'), ans(r, 'Preferred phone') || ans(r, 'Mobile number'), ans(r, 'Your job title')].filter(Boolean).join(' · '); },
      tag: function (r) { var v = ans(r, 'Were you a former Rotarian or are you a current member of another Rotary club?'); return v === 'Yes' ? 'Rotarian' : ''; },
      filterLabel: 'All applicants',
      filters: [['rotarian', 'Former / current Rotarians'], ['new', 'New to Rotary']],
      match: function (r, f) { var v = ans(r, 'Were you a former Rotarian or are you a current member of another Rotary club?'); return f === 'rotarian' ? v === 'Yes' : f === 'new' ? v !== 'Yes' : true; },
      stats: function (list) {
        var rot = list.filter(function (r) { return ans(r, 'Were you a former Rotarian or are you a current member of another Rotary club?') === 'Yes'; }).length;
        return [['Total applications', list.length], ['Last 7 days', list.filter(function (r) { return daysAgo(r.time) <= 7; }).length], ['Last 30 days', list.filter(function (r) { return daysAgo(r.time) <= 30; }).length], ['Former / current Rotarians', rot]];
      }
    },
    partners: {
      title: function (r) { return ans(r, 'Company or advertiser name') || 'Advertiser'; },
      sub: function (r) { return [ans(r, 'Contact person'), ans(r, 'Email address'), ans(r, 'Mobile number')].filter(Boolean).join(' · '); },
      tag: function (r) { return ans(r, 'Ad size and placement').split(' – ')[0]; },
      proof: function (r) { return ans(r, 'Proof of payment (uploaded file)'); },
      filterLabel: 'All ad sizes',
      filters: null,
      match: function (r, f) { return !f || ans(r, 'Ad size and placement') === f; },
      stats: function (list) {
        var total = list.reduce(function (s, r) { return s + peso(ans(r, 'Ad size and placement')); }, 0);
        var proofs = list.filter(function (r) { return driveId(ans(r, 'Proof of payment (uploaded file)')); }).length;
        return [['Total ads', list.length], ['Last 30 days', list.filter(function (r) { return daysAgo(r.time) <= 30; }).length], ['Ads value (listed rates)', 'Php ' + total.toLocaleString('en-US')], ['With proof of payment', proofs + ' of ' + list.length]];
      }
    }
  };

  /* Forms added from the dashboard: a simple view that fits any form. */
  function pick(f, r, re) {
    for (var i = 0; i < f.questions.length; i++) { var q = f.questions[i]; if (re.test(q) && r.answers[q]) return r.answers[q]; }
    return '';
  }
  function genericView(f) {
    return {
      title: function (r) {
        var full = pick(f, r, /full name|complete name|^name$|your name/i);
        if (full) return full;
        var first = pick(f, r, /first name|given name/i), last = pick(f, r, /last name|family name|surname/i);
        if (first || last) return [first, last].filter(Boolean).join(' ');
        var any = pick(f, r, /name/i);
        return any || r.answers[f.questions.filter(function (q) { return r.answers[q]; })[0]] || 'Response';
      },
      sub: function (r) { return [pick(f, r, /e-?mail/i), pick(f, r, /phone|mobile|contact number|cell/i)].filter(Boolean).join(' · '); },
      tag: function () { return ''; },
      filterLabel: '',
      filters: [],
      match: function () { return true; },
      stats: function (list) {
        return [['Total responses', list.length], ['Last 7 days', list.filter(function (r) { return daysAgo(r.time) <= 7; }).length], ['Last 30 days', list.filter(function (r) { return daysAgo(r.time) <= 30; }).length], ['Latest response', list[0] ? fmtDate(list[0].time) : '—']];
      }
    };
  }
  function viewFor(key) { return VIEWS[key] || (state.forms[key] ? genericView(state.forms[key]) : VIEWS.membership); }

  function current() { return state.forms[state.tab]; }
  function visible() {
    var f = current(); if (!f) return [];
    var v = viewFor(state.tab), q = state.q.toLowerCase();
    return f.responses.filter(function (r) {
      if (!v.match(r, state.filter)) return false;
      if (!q) return true;
      return Object.keys(r.answers).some(function (k) { return String(r.answers[k]).toLowerCase().indexOf(q) !== -1; });
    });
  }

  /* ---------- Copy emails (to paste as recipients) ---------- */

  var EMAIL_RE = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i;
  function emailOf(r) {
    var keys = Object.keys(r.answers || {});
    var ordered = keys.filter(function (k) { return /e-?mail/i.test(k); }).concat(keys);
    for (var i = 0; i < ordered.length; i++) {
      var m = String(r.answers[ordered[i]] || '').match(EMAIL_RE);
      if (m) return m[0].toLowerCase();
    }
    return '';
  }
  function uniqueEmails(list) {
    var seen = {}, out = [];
    list.forEach(function (r) { var e = emailOf(r); if (e && !seen[e]) { seen[e] = true; out.push(e); } });
    return out;
  }
  function checkedResponses() {
    var f = current(); if (!f || !f.responses) return [];
    return f.responses.filter(function (r) { return state.checked[r.id]; });
  }
  function renderMailbar() {
    var f = current();
    var shown = visible(), all = uniqueEmails(shown), some = uniqueEmails(checkedResponses());
    var n = checkedResponses().length;
    $('dbMailbar').hidden = !f || !!f.error || !(f.responses && f.responses.length);
    $('dbCopySome').disabled = !some.length;
    $('dbCopySome').textContent = some.length ? 'Copy ' + some.length + ' selected ' + (some.length === 1 ? 'email' : 'emails') : 'Copy selected emails';
    $('dbCopyAll').disabled = !all.length;
    $('dbCopyAll').textContent = 'Copy all ' + all.length + ' ' + (all.length === 1 ? 'email' : 'emails') + (shown.length !== ((f && f.responses) || []).length ? ' shown' : '');
    $('dbUncheck').hidden = !n;
    var pickable = shown.filter(function (r) { return emailOf(r); });
    var on = pickable.filter(function (r) { return state.checked[r.id]; }).length;
    $('dbCheckAll').checked = !!pickable.length && on === pickable.length;
    $('dbCheckAll').indeterminate = on > 0 && on < pickable.length;
    $('dbCheckAll').disabled = !pickable.length;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); } finally { document.body.removeChild(t); }
    });
  }
  var mailMsgTimer = null;
  function copyEmails(list) {
    if (!list.length) return;
    var text = list.join(', ');
    copyText(text).then(function () {
      $('dbMailMsg').textContent = 'Copied ' + list.length + (list.length === 1 ? ' email' : ' emails') + '. Paste into the To or Bcc field of your email (Bcc keeps addresses private).';
    }, function () {
      window.prompt('Copy these emails (Cmd+C or Ctrl+C):', text);
      $('dbMailMsg').textContent = '';
    });
    clearTimeout(mailMsgTimer);
    mailMsgTimer = setTimeout(function () { $('dbMailMsg').textContent = ''; }, 9000);
  }

  function renderStats() {
    var f = current(), v = viewFor(state.tab);
    $('dbStats').innerHTML = f ? v.stats(f.responses).map(function (s) {
      return '<div class="db-stat"><span class="db-stat-num">' + esc(s[1]) + '</span><span class="db-stat-label">' + esc(s[0]) + '</span></div>';
    }).join('') : '';
  }

  function renderFilter() {
    var f = current(), v = viewFor(state.tab), opts = v.filters;
    if (!opts && f) {
      var seen = {};
      f.responses.forEach(function (r) { var a = ans(r, 'Ad size and placement'); if (a) seen[a] = 1; });
      opts = Object.keys(seen).sort().map(function (a) { return [a, a.split(' – ')[0]]; });
    }
    $('dbFilter').hidden = !(opts && opts.length);
    $('dbFilter').innerHTML = '<option value="">' + esc(v.filterLabel) + '</option>' + (opts || []).map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (state.filter === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
    var links = [];
    if (f && f.editUrl) links.push('<a class="db-tool" href="' + esc(f.editUrl.replace(/\\/edit.*$/, '/edit#responses')) + '" target="_blank" rel="noopener">▤ <span>Google Forms</span></a>');
    if (f && f.sheetUrl) links.push('<a class="db-tool" href="' + esc(f.sheetUrl) + '" target="_blank" rel="noopener">▦ <span>Spreadsheet</span></a>');
    if (f && f.custom) links.push('<button type="button" class="db-tool db-tool-danger" id="dbRemove">✕ <span>Remove tab</span></button>');
    $('dbLinks').innerHTML = links.join('');
  }

  function renderList() {
    renderMailbar();
    var f = current(), v = viewFor(state.tab);
    if (!f) return;
    if (f.error) { $('dbList').innerHTML = '<div class="db-none">This form can\\'t be read right now. Check that it still exists and that the club account can edit it.</div>'; return; }
    var list = visible();
    if (!f.responses.length) { $('dbList').innerHTML = '<div class="db-none">No responses yet.</div>'; $('dbShown').textContent = '(0)'; return; }
    if (!list.length) { $('dbList').innerHTML = '<div class="db-none">No responses match your search.</div>'; $('dbShown').textContent = '(0 of ' + f.responses.length + ')'; return; }
    $('dbList').innerHTML = list.map(function (r) {
      var mail = emailOf(r);
      var tag = v.tag(r), hasProof = v.proof && driveId(v.proof(r));
      return '<div class="db-rowwrap' + (state.checked[r.id] ? ' is-checked' : '') + '">' +
        '<label class="db-check" title="' + (mail ? esc(mail) : 'No email in this response') + '"><input type="checkbox" class="db-pick" data-id="' + esc(r.id) + '"' + (state.checked[r.id] ? ' checked' : '') + (mail ? '' : ' disabled') + ' aria-label="Select ' + esc(v.title(r)) + '"></label>' +
        '<button type="button" class="db-row' + (state.selected === r.id ? ' is-selected' : '') + '" data-id="' + esc(r.id) + '">' +
        '<span class="db-row-title">' + esc(v.title(r)) + (daysAgo(r.time) <= 3 ? ' <span class="db-new">New</span>' : '') + '</span>' +
        '<span class="db-row-sub">' + esc(v.sub(r) || '—') + '</span>' +
        '<span class="db-row-side">' + (tag ? '<span class="db-tag">' + esc(tag) + '</span>' : '') + (hasProof ? '<span class="db-tag db-tag-proof">Proof ✓</span>' : '') + '</span>' +
        '<span class="db-row-date">' + esc(fmtDate(r.time)) + '</span></button></div>';
    }).join('');
    $('dbShown').textContent = '(' + list.length + (list.length === f.responses.length ? '' : ' of ' + f.responses.length) + ')';
  }

  function renderDetail() {
    var f = current(), v = viewFor(state.tab);
    var r = f && f.responses.filter(function (x) { return x.id === state.selected; })[0];
    var box = $('dbDetail');
    if (!r) { box.classList.remove('is-open'); box.innerHTML = '<div class="db-empty-detail">Select a response to see all its answers.</div>'; return; }
    var rows = f.questions.filter(function (q) { return r.answers[q]; }).map(function (q) {
      var val = r.answers[q], id = driveId(val);
      if (id && /proof of payment/i.test(q)) {
        var src = '/members/dashboard?proof=' + encodeURIComponent(id);
        return '<div class="db-qa db-qa-proof"><dt>' + esc(q) + '</dt><dd>' +
          '<a href="' + src + '" target="_blank" rel="noopener" class="db-proof"><img src="' + src + '" alt="Proof of payment" loading="lazy" onerror="this.parentNode.classList.add(\\'is-file\\')"><span>Open full size ↗</span></a>' +
          '<a class="db-small" href="' + esc(val) + '" target="_blank" rel="noopener">Open in Google Drive ↗</a></dd></div>';
      }
      var shown = /^https?:\\/\\//.test(val) ? '<a href="' + esc(val) + '" target="_blank" rel="noopener">' + esc(val) + '</a>'
        : /@/.test(val) && !/\\s/.test(val) ? '<a href="mailto:' + esc(val) + '">' + esc(val) + '</a>' : esc(val).replace(/\\n/g, '<br>');
      return '<div class="db-qa"><dt>' + esc(q) + '</dt><dd>' + shown + '</dd></div>';
    }).join('');
    box.innerHTML = '<div class="db-detail-head"><button type="button" class="db-close" id="dbClose" aria-label="Close">×</button>' +
      '<p class="db-eyebrow">' + esc(fmtDate(r.time, true)) + '</p><h2>' + esc(v.title(r)) + '</h2></div><dl class="db-qas">' + rows + '</dl>';
    box.classList.add('is-open');
    $('dbClose').addEventListener('click', function () { state.selected = null; renderList(); renderDetail(); });
  }

  var NAMES = { membership: 'Membership applications', partners: 'Partners & ads' };
  function renderTabs() {
    if (!state.order.length) return; // keep the starting tabs until the responses load
    if (!state.forms[state.tab]) state.tab = 'membership';
    $('dbTabs').innerHTML = state.order.map(function (k) {
      var f = state.forms[k], on = k === state.tab;
      var name = NAMES[k] || f.label || f.title || 'Form';
      return '<button type="button" role="tab" class="db-tab' + (on ? ' is-active' : '') + '" data-tab="' + esc(k) + '" aria-selected="' + on + '" title="' + esc(name) + '">' +
        '<span class="db-tab-name">' + esc(name) + '</span> <span class="db-count">' + (f.error ? '!' : f.responses.length) + '</span></button>';
    }).join('');
    var f = state.forms[state.tab];
    $('dbTitleForm').textContent = f ? '— ' + (NAMES[state.tab] || f.label || f.title || 'Form') : '';
  }
  function renderAll() {
    renderTabs(); renderStats(); renderFilter(); renderList(); renderDetail();
  }

  function load() {
    $('dbList').innerHTML = '<div class="db-loading"><span class="db-spin"></span> Loading responses from Google Forms…</div>';
    $('dbUpdated').textContent = 'Loading…'; $('dbLight').className = 'db-status-light';
    fetch('/members/dashboard?data=1', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) { return res.text().then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('The website answered with a page instead of data (status ' + res.status + ')'); } }); })
      .then(function (out) {
        if (!out.ok) throw new Error(out.error || 'error');
        state.forms = {}; state.order = [];
        out.forms.forEach(function (f) { state.forms[f.key] = f; state.order.push(f.key); });
        // A form picked in the navigation pane on another page (#tab=KEY)
        var wanted = (location.hash.match(/tab=([A-Za-z0-9_-]+)/) || [])[1];
        if (wanted && state.forms[wanted] && !state.openedFromHash) { state.tab = wanted; state.openedFromHash = true; }
        $('dbUpdated').textContent = 'Ready · responses updated ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        $('dbLight').className = 'db-status-light is-ok';
        renderAll();
      })
      .catch(function (err) {
        var msg = /^notConfigured/.test(String(err && err.message)) ? 'The dashboard isn\\'t connected to the club\\'s Google account yet.' : 'The responses couldn\\'t be loaded right now. Please try Refresh in a moment.';
        $('dbList').innerHTML = '<div class="db-none">' + esc(msg) + ' <span class="db-small">(' + esc(err && err.message) + ')</span></div>';
        $('dbUpdated').textContent = 'Couldn\\'t load the responses';
        $('dbLight').className = 'db-status-light is-bad';
      });
  }

  /* Add / remove a tab */
  function post(body) {
    return fetch('/members/dashboard', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) { return res.json(); });
  }
  var ADD_ERRORS = {
    link: 'That doesn\\'t look like a form edit link. Open the form in Google Forms and copy the address that ends in /edit.',
    noAccess: 'The club account can\\'t open that form. Add recallstarcamanava@gmail.com as an editor of the form, then try again.',
    exists: 'That form already has a tab.',
    tooMany: 'You can add up to 10 forms. Remove one first.'
  };
  function openAdd(show) {
    $('dbAdd').hidden = !show; $('dbAddMsg').textContent = '';
    if (show) { $('dbAddUrl').value = ''; $('dbAddLabel').value = ''; $('dbAddUrl').focus(); }
  }
  $('dbAddCancel').addEventListener('click', function () { openAdd(false); });
  $('dbAdd').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('dbAddGo'); btn.disabled = true; btn.textContent = 'Adding…'; $('dbAddMsg').textContent = '';
    post({ action: 'add', url: $('dbAddUrl').value.trim(), label: $('dbAddLabel').value.trim() })
      .then(function (out) {
        if (!out.ok) throw new Error(out.error || 'error');
        openAdd(false); state.tab = out.key; load();
      })
      .catch(function (err) { $('dbAddMsg').textContent = ADD_ERRORS[err.message] || 'The form couldn\\'t be added right now. Please try again.'; })
      .then(function () { btn.disabled = false; btn.textContent = 'Add tab'; });
  });
  $('dbLinks').addEventListener('click', function (e) {
    if (!e.target.closest('#dbRemove')) return;
    var f = current();
    if (!f || !window.confirm('Remove the "' + (f.label || f.title) + '" tab from the dashboard? The Google Form and its responses are not changed.')) return;
    post({ action: 'remove', key: state.tab }).then(function () { state.tab = 'membership'; load(); });
  });

  $('dbTabs').addEventListener('click', function (e) {
    var b = e.target.closest('.db-tab'); if (!b) return;
    state.tab = b.getAttribute('data-tab'); state.filter = ''; state.selected = null; state.checked = {};
    document.querySelectorAll('.db-tab').forEach(function (t) { var on = t === b; t.classList.toggle('is-active', on); t.setAttribute('aria-selected', on); });
    renderAll();
  });
  $('dbList').addEventListener('click', function (e) {
    var row = e.target.closest('.db-row'); if (!row) return;
    state.selected = row.getAttribute('data-id'); renderList(); renderDetail();
  });
  $('dbList').addEventListener('change', function (e) {
    var c = e.target.closest('.db-pick'); if (!c) return;
    var id = c.getAttribute('data-id');
    if (c.checked) state.checked[id] = true; else delete state.checked[id];
    c.closest('.db-rowwrap').classList.toggle('is-checked', c.checked);
    renderMailbar();
  });
  $('dbCheckAll').addEventListener('change', function () {
    var on = this.checked;
    visible().forEach(function (r) { if (!emailOf(r)) return; if (on) state.checked[r.id] = true; else delete state.checked[r.id]; });
    renderList();
  });
  $('dbCopySome').addEventListener('click', function () { copyEmails(uniqueEmails(checkedResponses())); });
  $('dbCopyAll').addEventListener('click', function () { copyEmails(uniqueEmails(visible())); });
  $('dbUncheck').addEventListener('click', function () { state.checked = {}; renderList(); });
  $('dbSearch').addEventListener('input', function () { state.q = this.value.trim(); renderList(); });
  $('dbFilter').addEventListener('change', function () { state.filter = this.value; renderList(); });
  $('dbRefresh').addEventListener('click', load);
  $('dbRefresh2').addEventListener('click', load);
  $('dbAddOpen').addEventListener('click', function () { openAdd($('dbAdd').hidden); });
  $('dbClear').addEventListener('click', function () { state.q = ''; state.filter = ''; $('dbSearch').value = ''; renderFilter(); renderList(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.selected) { state.selected = null; renderList(); renderDetail(); } });
  load();
})();
</script>
`;


function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ========================================
   Member Session (same format as callback.js)
   ======================================== */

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

/* The club's "Members Drive reader (website)" web app. A CLUB_DRIVE_URL
   setting in Cloudflare overrides it; the address itself is not secret
   (every request still needs CLUB_DRIVE_KEY). */
function clubDriveUrl(env) {
  return String(env.CLUB_DRIVE_URL || "").trim() ||
    "https://script.google.com/macros/s/AKfycbwXntYuD4sdywema76u6XFOZDYdz-ly7sCDw0Bruk18MiHlwJDt6ezy04ipF7XnYzEr/exec";
}
