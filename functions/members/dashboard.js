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
    return page(
      "Sign in with Google",
      `<div class="db-msg">
         <h1>Responses dashboard</h1>
         <p>Please sign in with your Google account to open the dashboard.</p>
         <p><a class="db-btn" href="/members/google/login">Sign in with Google</a></p>
       </div>`,
      401
    );
  }

  if (!admins.includes(email)) {
    return page(
      "Officers only",
      `<div class="db-msg">
         <h1>Officers only</h1>
         <p>The responses dashboard is only for the club officers who look after
            membership and partners. If you need access, please ask the club administrator.</p>
         <p><a href="/members/">Back to Members Area</a></p>
       </div>`,
      403
    );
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

  return page("Responses dashboard", DASHBOARD_HTML.replace("{{EMAIL}}", escapeHtml(email)), 200, noStore);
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
    <span class="db-brand"><img src="/assets/Club_logo.png" alt="" width="18" height="18"> All Star CAMANAVA</span>
    <nav class="db-menu" aria-label="Dashboard menu">
      <a href="/members/">Members Area</a>
      <a href="/members/google/drive">Members Drive</a>
      <a href="/">Website</a>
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
    <aside class="db-nav" aria-label="Forms">
      <p class="db-nav-head">Forms</p>
      <nav class="db-tabs" role="tablist" id="dbTabs">
        <button type="button" role="tab" class="db-tab is-active" data-tab="membership" aria-selected="true">
          Membership applications <span class="db-count">–</span>
        </button>
        <button type="button" role="tab" class="db-tab" data-tab="partners" aria-selected="false">
          Partners &amp; ads <span class="db-count">–</span>
        </button>
      </nav>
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
          <div class="db-grid-head" aria-hidden="true"><span>Name</span><span>Contact</span><span>Details</span><span>Received</span></div>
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
  var state = { forms: {}, order: [], tab: 'membership', q: '', filter: '', selected: null };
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
    var f = current(), v = viewFor(state.tab);
    if (!f) return;
    if (f.error) { $('dbList').innerHTML = '<div class="db-none">This form can\\'t be read right now. Check that it still exists and that the club account can edit it.</div>'; return; }
    var list = visible();
    if (!f.responses.length) { $('dbList').innerHTML = '<div class="db-none">No responses yet.</div>'; $('dbShown').textContent = '(0)'; return; }
    if (!list.length) { $('dbList').innerHTML = '<div class="db-none">No responses match your search.</div>'; $('dbShown').textContent = '(0 of ' + f.responses.length + ')'; return; }
    $('dbList').innerHTML = list.map(function (r) {
      var tag = v.tag(r), hasProof = v.proof && driveId(v.proof(r));
      return '<button type="button" class="db-row' + (state.selected === r.id ? ' is-selected' : '') + '" data-id="' + esc(r.id) + '">' +
        '<span class="db-row-title">' + esc(v.title(r)) + (daysAgo(r.time) <= 3 ? ' <span class="db-new">New</span>' : '') + '</span>' +
        '<span class="db-row-sub">' + esc(v.sub(r) || '—') + '</span>' +
        '<span class="db-row-side">' + (tag ? '<span class="db-tag">' + esc(tag) + '</span>' : '') + (hasProof ? '<span class="db-tag db-tag-proof">Proof ✓</span>' : '') + '</span>' +
        '<span class="db-row-date">' + esc(fmtDate(r.time)) + '</span></button>';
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
      return '<button type="button" role="tab" class="db-tab' + (on ? ' is-active' : '') + '" data-tab="' + esc(k) + '" aria-selected="' + on + '">' +
        esc(NAMES[k] || f.label || f.title || 'Form') + ' <span class="db-count">' + (f.error ? '!' : f.responses.length) + '</span></button>';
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
    state.tab = b.getAttribute('data-tab'); state.filter = ''; state.selected = null;
    document.querySelectorAll('.db-tab').forEach(function (t) { var on = t === b; t.classList.toggle('is-active', on); t.setAttribute('aria-selected', on); });
    renderAll();
  });
  $('dbList').addEventListener('click', function (e) {
    var row = e.target.closest('.db-row'); if (!row) return;
    state.selected = row.getAttribute('data-id'); renderList(); renderDetail();
  });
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

const DASHBOARD_CSS = `
  /* A classic business-application look (menu bar, toolbar, group boxes,
     grid, status bar) in the club's own teal, gold and type. */
  :root { --teal: #049393; --teal-d: #037373; --teal-dd: #024f53; --gold: #e8a93b; --ink: #0b2b2e; --muted: #4c6c6e; --line: #b9d6d6; --panel: #eef6f6; --head: #dcecec; }
  html, body { margin: 0; }
  body { background: linear-gradient(180deg, #dbeaea, #c9dede); min-height: 100vh; font-family: "Work Sans", system-ui, sans-serif; color: var(--ink); font-size: 15px; }
  .db { max-width: 1320px; margin: 14px auto; background: #f7fbfb; border: 1px solid #9fc4c4; border-radius: 10px 10px 4px 4px; overflow: hidden; box-shadow: 0 18px 40px -24px rgba(2,60,60,.55); }

  .db-menubar { display: flex; align-items: center; gap: 22px; padding: 6px 14px; background: linear-gradient(180deg, #ffffff, #e7f2f2); border-bottom: 1px solid var(--line); font-size: .85rem; }
  .db-brand { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: var(--teal-dd); }
  .db-brand img { border-radius: 50%; }
  .db-menu { display: flex; gap: 16px; }
  .db-menu a { color: var(--ink); text-decoration: none; }
  .db-menu a:hover { color: var(--teal-d); text-decoration: underline; }
  .db-user { margin-left: auto; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 40%; }

  .db-toolbar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 10px; background: linear-gradient(180deg, #f4fafa, #dcecec); border-bottom: 1px solid #a9cccc; }
  .db-tool { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 1px solid transparent; border-radius: 4px; background: none; color: var(--teal-dd); font: 600 .85rem "Work Sans", sans-serif; text-decoration: none; cursor: pointer; white-space: nowrap; }
  .db-tool:hover { background: #fff; border-color: #a9cccc; }
  .db-tool-ok { width: 30px; padding: 0; justify-content: center; color: #fff; background: radial-gradient(circle at 35% 30%, #4cd6a0, #1f9a6a); border-radius: 50%; border-color: #17845a; }
  .db-tool-ok:hover { background: radial-gradient(circle at 35% 30%, #5ee0ac, #1f9a6a); border-color: #17845a; }
  .db-tool-danger { color: #a33a2e; }
  .db-command input { width: 300px; max-width: 46vw; height: 28px; box-sizing: border-box; padding: 0 10px; border: 1px solid #8fb8b8; border-radius: 3px; background: #fff; font: 15px "Work Sans", sans-serif; box-shadow: inset 0 1px 2px rgba(0,0,0,.08); }
  .db-command input:focus { outline: 2px solid var(--gold); outline-offset: 0; }
  .db-sep { width: 1px; height: 22px; background: #a9cccc; margin: 0 4px; }
  .db-links { display: inline-flex; gap: 2px; flex-wrap: wrap; }

  .db-titlebar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; background: linear-gradient(180deg, #e9f4f4, #d3e7e7); border-bottom: 1px solid var(--line); }
  .db-titlebar h1 { margin: 0; font-family: "Fraunces", Georgia, serif; font-style: italic; font-size: 1.35rem; color: var(--teal-dd); }
  .db-titlebar h1 span { font-style: normal; font-family: "Work Sans", sans-serif; font-size: .95rem; font-weight: 600; color: var(--muted); }
  .db-titlebar-note { font-size: .75rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #8a5a00; background: #fff4dc; border: 1px solid #f0d69a; padding: 3px 8px; border-radius: 3px; }

  .db-frame { display: grid; grid-template-columns: 230px minmax(0, 1fr); min-height: 70vh; }
  .db-nav { background: linear-gradient(180deg, var(--teal-dd) 0%, var(--teal-dd) 40%, #013d40 100%); color: #e8f7f7; padding: 10px 0; }
  .db-nav-head { margin: 4px 14px 8px; font-size: .72rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #9fdede; }
  .db-tabs { display: flex; flex-direction: column; }
  .db-tab { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; text-align: left; border: 0; border-left: 4px solid transparent; background: none; padding: 9px 12px 9px 10px; color: #e8f7f7; font: 600 .9rem "Work Sans", sans-serif; cursor: pointer; }
  .db-tab:hover { background: rgba(255,255,255,.08); }
  .db-tab.is-active { background: linear-gradient(90deg, rgba(255,255,255,.22), rgba(255,255,255,.08)); border-left-color: var(--gold); color: #fff; }
  .db-count { min-width: 22px; padding: 1px 7px; border-radius: 3px; background: rgba(255,255,255,.16); color: #fff; font-size: .78rem; text-align: center; }

  .db-work { padding: 14px; background: #f7fbfb; min-width: 0; }
  .db-group { background: #fff; border: 1px solid var(--line); border-radius: 4px; margin-bottom: 12px; }
  .db-group-head { margin: 0; padding: 6px 12px; font: 700 .85rem "Work Sans", sans-serif; color: var(--teal-dd); background: linear-gradient(180deg, #eef7f7, var(--head)); border-bottom: 1px solid var(--line); border-radius: 4px 4px 0 0; }
  .db-group-head span { color: var(--muted); font-weight: 600; }
  .db-group-body { padding: 12px; }

  .db-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .db-stat { border: 1px solid #d3e7e7; border-radius: 3px; padding: 10px 12px; background: linear-gradient(180deg, #ffffff, #f2f9f9); border-left: 4px solid var(--teal); }
  .db-stat-num { display: block; font-family: "Fraunces", Georgia, serif; font-size: 1.45rem; font-weight: 700; color: var(--teal-d); line-height: 1.1; }
  .db-stat-label { display: block; margin-top: 3px; font-size: .8rem; color: var(--muted); }

  .db-tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .db-field { display: inline-flex; align-items: center; gap: 10px; font-size: .85rem; font-weight: 600; color: var(--muted); }
  .db-field select { min-width: 240px; height: 30px; border: 1px solid #8fb8b8; border-radius: 3px; background: #fff; font: 15px "Work Sans", sans-serif; padding: 0 8px; color: var(--ink); }
  .db-field select[hidden] { display: none; }
  .db-field:has(select[hidden]) { display: none; }

  .db-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px; border-radius: 4px; border: 1px solid #c98f22; background: linear-gradient(180deg, #ffe7a8, #f2c25c); color: #3b2a00; font: 600 .88rem "Work Sans", sans-serif; text-decoration: none; cursor: pointer; }
  .db-btn:hover { background: linear-gradient(180deg, #fff0c6, #f5cb6d); }
  .db-btn-ghost { background: linear-gradient(180deg, #ffffff, #e9f3f3); border-color: #9fc4c4; color: var(--teal-dd); }
  .db-btn-ghost:hover { background: #fff; }
  .db-btn-sm { padding: 5px 12px; }
  .db-small { font-size: .8rem; color: var(--muted); font-weight: 500; }

  .db-body { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .db-results { margin-bottom: 0; overflow: hidden; }
  .db-grid-head, .db-row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.25fr) minmax(0, 1.15fr) 104px; gap: 10px; align-items: center; }
  .db-grid-head { padding: 6px 12px; background: #f1f7f7; border-bottom: 1px solid var(--line); font-size: .74rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .db-list { max-height: 62vh; overflow: auto; }
  .db-row { width: 100%; text-align: left; padding: 8px 12px; border: 0; border-bottom: 1px solid #e3efef; background: #fff; cursor: pointer; font: inherit; color: inherit; }
  .db-row:nth-child(even) { background: #f7fbfb; }
  .db-row:hover { background: #fff8e6; }
  .db-row.is-selected { background: #fdeec4; box-shadow: inset 3px 0 0 var(--gold); }
  .db-row-title { font-weight: 700; overflow-wrap: anywhere; }
  .db-row-sub { font-size: .85rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .db-row-side { display: flex; gap: 4px; flex-wrap: wrap; min-width: 0; }
  .db-row-date { font-size: .8rem; color: #5f7f81; text-align: right; }
  .db-tag { font-size: .7rem; font-weight: 700; padding: 1px 6px; border-radius: 3px; background: #fff4dc; color: #8a5a00; border: 1px solid #f0d69a; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; box-sizing: border-box; }
  .db-tag-proof { background: #e3f6ea; color: #1f7a45; border-color: #b6e2c6; }
  .db-new { font-size: .64rem; font-weight: 700; padding: 1px 5px; border-radius: 3px; background: var(--teal); color: #fff; vertical-align: 1px; }

  .db-detail { position: sticky; top: 10px; margin-bottom: 0; padding: 0 0 8px; max-height: calc(100vh - 40px); overflow: auto; }
  .db-empty-detail, .db-none, .db-loading { color: var(--muted); padding: 24px 16px; text-align: center; font-size: .92rem; }
  .db-detail-head { position: sticky; top: 0; z-index: 1; padding: 8px 48px 8px 14px; background: linear-gradient(180deg, #eef7f7, var(--head)); border-bottom: 1px solid var(--line); }
  .db-detail-head .db-eyebrow { margin: 0; font-size: .72rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--teal-d); }
  .db-detail-head h2 { font-family: "Fraunces", Georgia, serif; margin: 2px 0 0; font-size: 1.2rem; }
  .db-close { position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; border-radius: 4px; border: 1px solid #9fc4c4; background: #fff; color: var(--teal-dd); font-size: 1.2rem; cursor: pointer; }
  .db-qas { margin: 0; padding: 0 14px; display: grid; grid-template-columns: minmax(120px, 38%) minmax(0, 1fr); }
  .db-qa { display: contents; }
  .db-qa dt, .db-qa dd { padding: 7px 0; border-bottom: 1px solid #edf5f5; }
  .db-qa dt { font-size: .8rem; font-weight: 600; color: var(--muted); padding-right: 12px; }
  .db-qa dd { margin: 0; word-break: break-word; font-size: .92rem; }
  .db-qa dd a { color: var(--teal-d); }
  .db-qa-proof dt, .db-qa-proof dd { grid-column: 1 / -1; }
  .db-qa-proof dd { padding-top: 0; }
  .db-proof { display: block; margin: 4px 0 6px; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; background: #f6fbfb; text-decoration: none; }
  .db-proof img { display: block; width: 100%; max-height: 520px; object-fit: contain; background: #fff; }
  .db-proof span { display: block; padding: 6px 10px; font-size: .82rem; font-weight: 600; color: var(--teal-d); border-top: 1px solid var(--line); }
  .db-proof.is-file img { display: none; }

  .db-add .db-group-body p { margin: 0 0 10px; color: var(--muted); font-size: .88rem; }
  .db-add label { display: block; font-weight: 600; font-size: .85rem; margin-bottom: 10px; }
  .db-add input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; font: 16px "Work Sans", sans-serif; height: 32px; padding: 0 10px; border: 1px solid #8fb8b8; border-radius: 3px; }
  .db-add-msg { color: #b03a2e !important; font-weight: 600; min-height: 1em; }
  .db-add-actions { display: flex; gap: 8px; justify-content: flex-end; }

  .db-status { display: flex; align-items: center; gap: 8px; padding: 5px 12px; background: linear-gradient(180deg, #e3efef, #cfe3e3); border-top: 1px solid #a9cccc; font-size: .8rem; color: var(--muted); }
  .db-status-light { width: 10px; height: 10px; border-radius: 50%; background: #c9d6d6; box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); }
  .db-status-light.is-ok { background: #2fbf7a; }
  .db-status-light.is-bad { background: #d9534f; }
  .db-status-right { margin-left: auto; }

  .db-spin { display: inline-block; width: 14px; height: 14px; border: 2px solid #bfe3e3; border-top-color: var(--teal); border-radius: 50%; animation: dbspin .8s linear infinite; vertical-align: -2px; margin-right: 6px; }
  @keyframes dbspin { to { transform: rotate(360deg); } }

  .db-msg { max-width: 560px; margin: 80px auto; padding: 24px 26px; background: #fff; border: 1px solid #9fc4c4; border-radius: 6px; font-family: "Work Sans", sans-serif; color: var(--ink); }
  .db-msg h1 { font-family: "Fraunces", Georgia, serif; margin-top: 0; }
  .db-msg a { color: var(--teal-d); font-weight: 600; }

  @media (max-width: 1000px) {
    .db { margin: 0; border-radius: 0; border-left: 0; border-right: 0; }
    .db-frame { grid-template-columns: minmax(0, 1fr); }
    .db-nav { min-width: 0; }
    .db-nav { padding: 6px 8px; }
    .db-nav-head { display: none; }
    .db-tabs { flex-direction: row; overflow-x: auto; gap: 4px; }
    .db-tab { width: auto; white-space: nowrap; border-left: 0; border-bottom: 3px solid transparent; border-radius: 4px 4px 0 0; }
    .db-tab.is-active { border-bottom-color: var(--gold); }
    .db-body { grid-template-columns: minmax(0, 1fr); }
    .db-detail { display: none; position: fixed; inset: 0; z-index: 50; border-radius: 0; max-height: none; top: 0; }
    .db-detail.is-open { display: block; }
    .db-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 640px) {
    .db-menu, .db-titlebar-note, .db-status-right { display: none; }
    .db-titlebar h1 span { display: block; margin-top: 2px; }
    .db-user { max-width: 70%; }
    .db-tool span { display: none; }
    .db-command { flex: 1 1 160px; }
    .db-command input { width: 100%; max-width: none; }
    .db-work { padding: 10px; }
    .db-grid-head { display: none; }
    .db-row { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "t d" "s s" "x x"; row-gap: 2px; }
    .db-row-title { grid-area: t; } .db-row-date { grid-area: d; } .db-row-sub { grid-area: s; } .db-row-side { grid-area: x; }
    .db-row-side:empty { display: none; }
    .db-field select { min-width: 0; width: 100%; }
    .db-field { flex: 1; }
    .db-qas { grid-template-columns: 1fr; }
    .db-qa dt { border-bottom: 0; padding-bottom: 0; }
    .db-qa dd { padding-top: 2px; }
  }
`;

function page(title, body, status = 200, headers = {}) {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="#00cccc">
  <link rel="icon" type="image/png" href="/assets/Club_logo.png">
  <title>${escapeHtml(title)} — All Star CAMANAVA</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Work+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>${DASHBOARD_CSS}</style>
</head>
<body>
${body}
</body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=UTF-8",
        ...headers,
      },
    }
  );
}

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
