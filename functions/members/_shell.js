/*
 * ========================================
 * Members Area Shell
 *
 * The screen shared by the Members Drive and the Responses
 * dashboard: menu bar, toolbar, title bar, navigation pane,
 * work area and status bar. Styles: /assets/css/members-app.css.
 *
 * It is shown inside the website's own page (header, menus and
 * footer) by reading /members/app-frame/ (members/app-frame.html)
 * and putting the screen where its marker is. If that page
 * can't be read, the screen is shown on its own.
 * ========================================
 */

const MARKER = "<!--MEMBERS_APP-->";

/*
 * Change this whenever members-app.css or members-tree.js changes,
 * so browsers load the new copy instead of one they saved earlier
 * (the website lets browsers keep these files for up to 4 hours).
 */
const ASSET_VERSION = "2027-01-01-5";

const STYLES = `<link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600;1,9..144,700&family=Work+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/members-app.css?v=${ASSET_VERSION}">`;

/*
 * The navigation pane, organized like Google Drive:
 *
 *   ▸ Members Drive         (opens into the member's folders,
 *                             which open into their subfolders)
 *   ▸ Share photos          (every member; opens into the albums)
 *   ▸ Responses dashboard   (officers; opens into the forms)
 *   ───────────────
 *   Club website · Log out
 *
 * active:  "drive", "photos" or "dashboard"
 * officer: show the Responses dashboard
 * roots:   the member's folders [{id, name}] (Members Drive pages);
 *          left out, they load when Members Drive is opened
 * current: the folder being shown; parent: its parent folder
 * open:    folder ids to show open
 * tabs:    the dashboard's form tabs (Responses dashboard page)
 * Opening and closing is done by /assets/js/members-tree.js.
 */
export function navPane({
  active = "",
  officer = false,
  roots = null,
  current = "",
  parent = "",
  open = [],
  tabs = "",
}) {
  const node = (f) =>
    `<li class="ma-node" data-id="${escapeHtml(f.id)}"><div class="ma-node-row${String(f.id) === String(current) ? " is-current" : ""}"><button type="button" class="ma-caret" aria-expanded="false" aria-label="Show subfolders"></button><a href="/members/google/drive?folder=${encodeURIComponent(f.id)}" title="${escapeHtml(f.name)}"><span class="ma-fold" aria-hidden="true">📁</span><span class="ma-name">${escapeHtml(f.name)}</span></a></div><ul class="ma-children" hidden></ul></li>`;

  const tree = `<ul class="ma-tree" id="maTree" data-current="${escapeHtml(current)}" data-parent="${escapeHtml(parent)}" data-open="${escapeHtml(open.filter(Boolean).join(","))}"${roots ? "" : ' data-lazy="1"'}>${roots ? roots.map(node).join("") : ""}</ul>`;

  const driveSect = `<div class="ma-sect${active === "drive" ? " is-open is-active" : ""}" data-sect="drive">
        <div class="ma-sect-row${active === "drive" ? (current ? " is-here" : " is-current") : ""}">
          <button type="button" class="ma-caret" aria-expanded="${active === "drive"}" aria-label="Show folders"></button>
          <a href="/members/google/drive"${active === "drive" ? ' aria-current="page"' : ""}><span class="ico" aria-hidden="true">🗂</span>Members Drive</a>
        </div>
        ${tree}
      </div>`;

  const dashSect = officer
    ? `<div class="ma-sect${active === "dashboard" ? " is-open is-active" : ""}" data-sect="dashboard">
        <div class="ma-sect-row${active === "dashboard" ? (tabs ? " is-here" : " is-current") : ""}">
          <button type="button" class="ma-caret" aria-expanded="${active === "dashboard"}" aria-label="Show forms"></button>
          <a href="/members/dashboard"${active === "dashboard" ? ' aria-current="page"' : ""}><span class="ico" aria-hidden="true">▤</span>Responses dashboard</a>
        </div>
        ${tabs || '<ul class="ma-sublist" data-src="/members/dashboard?data=1" data-kind="forms"></ul>'}
      </div>`
    : "";

  const photosSect = `<div class="ma-sect${active === "photos" ? " is-open is-active" : ""}" data-sect="photos">
        <div class="ma-sect-row${active === "photos" ? " is-here" : ""}">
          <button type="button" class="ma-caret" aria-expanded="${active === "photos"}" aria-label="Show albums"></button>
          <a href="/members/photos"${active === "photos" ? ' aria-current="page"' : ""}><span class="ico" aria-hidden="true">📷</span>Share photos</a>
        </div>
        <ul class="ma-sublist" data-src="/members/photos?data=1" data-kind="photos"></ul>
      </div>`;

  return `<p class="db-nav-head">Members Area</p>
      ${driveSect}
      ${photosSect}
      ${dashSect}
      <div class="ma-nav-foot">
        <a class="db-navlink ma-site" href="/"><span class="ico" aria-hidden="true">🌐</span>Club website</a>
        <a class="db-navlink is-logout" href="/members/logout"><span class="ico" aria-hidden="true">⎋</span>Log out</a>
      </div>
      <script src="/assets/js/members-tree.js?v=${ASSET_VERSION}" defer></script>`;
}

/* The full screen, from menu bar to status bar. */
export function appFrame({
  heading,
  headingNote = "",
  active = "",
  email = "",
  toolbar = "",
  nav = "",
  content = "",
  status = "Ready",
  ok = true,
  officer = false,
}) {
  return `<div class="db">

  <div class="db-menubar">
    <a class="db-brand" href="/members/"><img src="/assets/Club_logo.png" alt="" width="18" height="18"> All Star CAMANAVA</a>
    <nav class="db-menu" aria-label="Members Area menu">
      <a href="/members/">Members Area</a>
      <a href="/">Website</a>
      <a href="/members/logout" class="is-logout">Log out</a>
    </nav>
    <span class="db-user" title="Signed in">👤 ${email ? escapeHtml(email) : "Member"}</span>
  </div>

  <div class="db-toolbar" role="toolbar" aria-label="Page tools">
    <a class="db-tool db-tool-ok" href="javascript:location.reload()" title="Refresh this page" aria-label="Refresh">✔</a>
    ${toolbar}
  </div>

  <div class="db-titlebar">
    <h1>${escapeHtml(heading)} ${headingNote}</h1>
    <span class="db-titlebar-note">Members only</span>
  </div>

  <div class="db-frame">
    <aside class="db-nav" aria-label="Members Area">
      ${nav || navPane({ active, officer })}
    </aside>
    <main class="db-work">
      ${content}
    </main>
  </div>

  <footer class="db-status">
    <span class="db-status-light ${ok ? "is-ok" : "is-bad"}" id="dbLight"></span>
    <span id="dbUpdated">${escapeHtml(status)}</span>
    <span class="db-status-right">allstarcamanava.org · Members Area</span>
  </footer>

</div>`;
}

/*
 * A whole page: the website's header and footer around `body`
 * (the screen plus any script). Falls back to a plain page.
 */
export async function sitePage(env, request, { title, body, status = 200, headers = {} }) {
  const fullTitle = `${escapeHtml(title)} — Members Area · Rotary E-Club of All Star CAMANAVA`;
  let html = "";

  try {
    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      const res = await env.ASSETS.fetch(
        new Request(new URL("/members/app-frame/", request.url).toString())
      );
      if (res.ok) {
        const frame = await res.text();
        if (frame.includes(MARKER)) {
          html = frame
            .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${fullTitle}</title>\n  <meta name="robots" content="noindex, nofollow">\n  ${STYLES}`)
            .replace(MARKER, () => body);
        }
      }
    }
  } catch {
    html = "";
  }

  if (!html) {
    html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="#037373">
  <link rel="icon" type="image/png" href="/assets/Club_logo.png">
  <title>${fullTitle}</title>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-HPTE0Z5MEC"></script>
  <script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag("js", new Date()); gtag("config", "G-HPTE0Z5MEC");</script>
  ${STYLES}
</head>
<body class="db-page">
${body}
</body>
</html>`;
  }

  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      ...headers,
    },
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
