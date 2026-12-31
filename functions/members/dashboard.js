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

  return page("Responses dashboard", DASHBOARD_HTML, 200, noStore);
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

  <header class="db-top">
    <div>
      <p class="db-eyebrow">Members Area · Officers only</p>
      <h1>Responses dashboard</h1>
      <p class="db-sub">Responses from the club's Google Forms. <span id="dbUpdated"></span></p>
    </div>
    <div class="db-top-actions">
      <button type="button" class="db-btn db-btn-ghost" id="dbRefresh">↻ Refresh</button>
      <a class="db-btn db-btn-ghost" href="/members/">Members Area</a>
    </div>
  </header>

  <nav class="db-tabs" role="tablist" id="dbTabs">
    <button type="button" role="tab" class="db-tab is-active" data-tab="membership" aria-selected="true">
      Membership applications <span class="db-count">–</span>
    </button>
    <button type="button" role="tab" class="db-tab" data-tab="partners" aria-selected="false">
      Partners &amp; ads <span class="db-count">–</span>
    </button>
    <button type="button" class="db-tab db-tab-add" id="dbAddOpen">+ Add a form</button>
  </nav>

  <form class="db-add" id="dbAdd" hidden>
    <h2>Add a Google Form</h2>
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
  </form>

  <section class="db-stats" id="dbStats" aria-live="polite"></section>

  <div class="db-tools">
    <input type="search" id="dbSearch" placeholder="Search name, email, phone…" aria-label="Search responses">
    <select id="dbFilter" aria-label="Filter"></select>
    <span class="db-links" id="dbLinks"></span>
  </div>

  <div class="db-body">
    <div class="db-list" id="dbList">
      <div class="db-loading"><span class="db-spin"></span> Loading responses from Google Forms…</div>
    </div>
    <aside class="db-detail" id="dbDetail" aria-live="polite">
      <div class="db-empty-detail">Select a response to see all its answers.</div>
    </aside>
  </div>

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
    if (f && f.editUrl) links.push('<a href="' + esc(f.editUrl.replace(/\\/edit.*$/, '/edit#responses')) + '" target="_blank" rel="noopener">Open in Google Forms ↗</a>');
    if (f && f.sheetUrl) links.push('<a href="' + esc(f.sheetUrl) + '" target="_blank" rel="noopener">Open spreadsheet ↗</a>');
    if (f && f.custom) links.push('<button type="button" class="db-linkbtn" id="dbRemove">Remove this tab</button>');
    $('dbLinks').innerHTML = links.join('');
  }

  function renderList() {
    var f = current(), v = viewFor(state.tab);
    if (!f) return;
    if (f.error) { $('dbList').innerHTML = '<div class="db-none">This form can\\'t be read right now. Check that it still exists and that the club account can edit it.</div>'; return; }
    var list = visible();
    if (!f.responses.length) { $('dbList').innerHTML = '<div class="db-none">No responses yet.</div>'; return; }
    if (!list.length) { $('dbList').innerHTML = '<div class="db-none">No responses match your search.</div>'; return; }
    $('dbList').innerHTML = list.map(function (r) {
      var tag = v.tag(r), hasProof = v.proof && driveId(v.proof(r));
      return '<button type="button" class="db-row' + (state.selected === r.id ? ' is-selected' : '') + '" data-id="' + esc(r.id) + '">' +
        '<span class="db-row-main"><span class="db-row-title">' + esc(v.title(r)) + (daysAgo(r.time) <= 3 ? ' <span class="db-new">New</span>' : '') + '</span>' +
        '<span class="db-row-sub">' + esc(v.sub(r)) + '</span></span>' +
        '<span class="db-row-side">' + (tag ? '<span class="db-tag">' + esc(tag) + '</span>' : '') + (hasProof ? '<span class="db-tag db-tag-proof">Proof ✓</span>' : '') +
        '<span class="db-row-date">' + esc(fmtDate(r.time)) + '</span></span></button>';
    }).join('');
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
    }).join('') + '<button type="button" class="db-tab db-tab-add" id="dbAddOpen">+ Add a form</button>';
  }
  function renderAll() {
    renderTabs(); renderStats(); renderFilter(); renderList(); renderDetail();
  }

  function load() {
    $('dbList').innerHTML = '<div class="db-loading"><span class="db-spin"></span> Loading responses from Google Forms…</div>';
    fetch('/members/dashboard?data=1', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) { return res.text().then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('The website answered with a page instead of data (status ' + res.status + ')'); } }); })
      .then(function (out) {
        if (!out.ok) throw new Error(out.error || 'error');
        state.forms = {}; state.order = [];
        out.forms.forEach(function (f) { state.forms[f.key] = f; state.order.push(f.key); });
        $('dbUpdated').textContent = 'Updated ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + '.';
        renderAll();
      })
      .catch(function (err) {
        var msg = /^notConfigured/.test(String(err && err.message)) ? 'The dashboard isn\\'t connected to the club\\'s Google account yet.' : 'The responses couldn\\'t be loaded right now. Please try Refresh in a moment.';
        $('dbList').innerHTML = '<div class="db-none">' + esc(msg) + ' <span class="db-small">(' + esc(err && err.message) + ')</span></div>';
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
    if (e.target.closest('#dbAddOpen')) { openAdd(true); return; }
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
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.selected) { state.selected = null; renderList(); renderDetail(); } });
  load();
})();
</script>
`;

const DASHBOARD_CSS = `
  body { background: #f3f9f9; }
  .db { max-width: 1240px; margin: 0 auto; padding: 28px 22px 60px; font-family: "Work Sans", system-ui, sans-serif; color: #0b2b2e; }
  .db-top { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
  .db-eyebrow { margin: 0 0 4px; font-size: .74rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #037a7a; }
  .db h1 { font-family: "Fraunces", Georgia, serif; font-size: clamp(1.7rem, 3vw, 2.3rem); margin: 0; }
  .db-sub { margin: 6px 0 0; color: #4c6c6e; }
  .db-top-actions { display: flex; gap: 10px; }
  .db-btn { display: inline-flex; align-items: center; gap: 6px; padding: 9px 16px; border-radius: 999px; border: 0; background: linear-gradient(180deg, #11bfbf, #049393); color: #fff; font: 600 .92rem "Work Sans", sans-serif; text-decoration: none; cursor: pointer; box-shadow: 0 6px 14px -8px rgba(0,100,100,.6); }
  .db-btn-ghost { background: #fff; color: #037373; border: 1px solid #cfeaea; box-shadow: none; }
  .db-btn-ghost:hover { background: #eaf6f6; }
  .db-tabs { display: flex; gap: 8px; border-bottom: 1px solid #d6ecec; margin-bottom: 18px; overflow-x: auto; }
  .db-tab { border: 0; background: none; padding: 12px 6px; margin-right: 18px; font: 600 1rem "Work Sans", sans-serif; color: #4c6c6e; border-bottom: 3px solid transparent; cursor: pointer; white-space: nowrap; }
  .db-tab.is-active { color: #037373; border-bottom-color: #049393; }
  .db-tab-add { color: #037373; margin-left: auto; margin-right: 0; }
  .db-add { background: #fff; border: 1px solid #d6ecec; border-radius: 16px; padding: 18px 20px; margin-bottom: 18px; max-width: 720px; }
  .db-add h2 { font-family: "Fraunces", Georgia, serif; margin: 0 0 6px; font-size: 1.25rem; }
  .db-add p { margin: 0 0 12px; color: #4c6c6e; font-size: .92rem; }
  .db-add label { display: block; font-weight: 600; font-size: .9rem; margin-bottom: 12px; }
  .db-add input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; font: 16px "Work Sans", sans-serif; padding: 9px 12px; border: 1.5px solid #cfeaea; border-radius: 10px; }
  .db-add-msg { color: #c0392b !important; font-weight: 600; min-height: 1em; }
  .db-add-actions { display: flex; gap: 10px; justify-content: flex-end; }
  .db-linkbtn { border: 0; background: none; padding: 0; font: 600 .9rem "Work Sans", sans-serif; color: #b03a2e; text-decoration: underline; cursor: pointer; }
  .db-count { display: inline-block; min-width: 26px; padding: 1px 8px; margin-left: 6px; border-radius: 999px; background: #e3f3f3; color: #037373; font-size: .82rem; }
  .db-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 18px; }
  .db-stat { background: #fff; border: 1px solid #d6ecec; border-radius: 16px; padding: 16px 18px; box-shadow: 0 10px 24px -22px rgba(0,80,80,.6); }
  .db-stat-num { display: block; font-family: "Fraunces", Georgia, serif; font-size: 1.7rem; font-weight: 700; color: #037373; line-height: 1.1; }
  .db-stat-label { display: block; margin-top: 4px; font-size: .86rem; color: #4c6c6e; }
  .db-tools { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; }
  .db-tools input, .db-tools select { font: 16px "Work Sans", sans-serif; padding: 9px 12px; border: 1.5px solid #cfeaea; border-radius: 10px; background: #fff; color: #0b2b2e; }
  .db-tools input { flex: 1 1 260px; }
  .db-links { display: flex; gap: 14px; margin-left: auto; font-size: .9rem; }
  .db-links a, .db-small { color: #037373; font-weight: 600; }
  .db-small { font-size: .82rem; font-weight: 500; }
  .db-body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: 16px; align-items: start; }
  .db-list { background: #fff; border: 1px solid #d6ecec; border-radius: 16px; overflow: hidden; }
  .db-row { display: flex; width: 100%; gap: 12px; justify-content: space-between; align-items: center; text-align: left; padding: 14px 16px; border: 0; border-bottom: 1px solid #e8f3f3; background: #fff; cursor: pointer; font: inherit; color: inherit; }
  .db-row:hover { background: #f4fbfb; }
  .db-row.is-selected { background: #e6f6f6; box-shadow: inset 4px 0 0 #049393; }
  .db-row-main { min-width: 0; }
  .db-row-title { display: block; font-weight: 700; }
  .db-row-sub { display: block; font-size: .86rem; color: #4c6c6e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .db-row-side { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex: none; }
  .db-row-date { font-size: .8rem; color: #6a8a8c; }
  .db-tag { font-size: .72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #fff4dc; color: #8a5a00; }
  .db-tag-proof { background: #e3f6ea; color: #1f7a45; }
  .db-new { font-size: .68rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: #049393; color: #fff; vertical-align: 2px; }
  .db-detail { position: sticky; top: 16px; background: #fff; border: 1px solid #d6ecec; border-radius: 16px; padding: 20px 22px; max-height: calc(100vh - 32px); overflow: auto; }
  .db-empty-detail, .db-none, .db-loading { color: #4c6c6e; padding: 26px 18px; text-align: center; }
  .db-detail-head { position: relative; padding-right: 40px; margin-bottom: 8px; }
  .db-detail-head h2 { font-family: "Fraunces", Georgia, serif; margin: 0; font-size: 1.45rem; }
  .db-close { position: absolute; top: -6px; right: -8px; width: 38px; height: 38px; border-radius: 50%; border: 0; background: #eaf6f6; color: #037373; font-size: 1.5rem; cursor: pointer; }
  .db-qas { margin: 0; }
  .db-qa { padding: 10px 0; border-bottom: 1px solid #eef6f6; }
  .db-qa dt { font-size: .78rem; font-weight: 700; letter-spacing: .03em; color: #4c6c6e; margin-bottom: 2px; }
  .db-qa dd { margin: 0; word-break: break-word; }
  .db-qa dd a { color: #037373; }
  .db-proof { display: block; margin: 6px 0 6px; border: 1px solid #d6ecec; border-radius: 12px; overflow: hidden; background: #f6fbfb; text-decoration: none; }
  .db-proof img { display: block; width: 100%; max-height: 520px; object-fit: contain; background: #fff; }
  .db-proof span { display: block; padding: 8px 12px; font-size: .85rem; font-weight: 600; color: #037373; }
  .db-proof.is-file img { display: none; }
  .db-spin { display: inline-block; width: 16px; height: 16px; border: 2px solid #bfe3e3; border-top-color: #049393; border-radius: 50%; animation: dbspin .8s linear infinite; vertical-align: -3px; margin-right: 6px; }
  @keyframes dbspin { to { transform: rotate(360deg); } }
  .db-msg { max-width: 560px; margin: 80px auto; padding: 0 22px; font-family: "Work Sans", sans-serif; color: #0b2b2e; }
  .db-msg h1 { font-family: "Fraunces", Georgia, serif; }
  .db-msg a { color: #037373; font-weight: 600; }
  .db-msg .db-btn { color: #fff; }
  @media (max-width: 900px) {
    .db-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .db-body { grid-template-columns: 1fr; }
    .db-detail { display: none; position: fixed; inset: 0; z-index: 50; border-radius: 0; max-height: none; top: 0; }
    .db-detail.is-open { display: block; }
    .db-links { margin-left: 0; }
  }
  @media (max-width: 520px) {
    .db { padding: 18px 14px 48px; }
    .db-stat { padding: 12px 14px; }
    .db-stat-num { font-size: 1.35rem; }
    .db-row-side .db-tag { display: none; }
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
