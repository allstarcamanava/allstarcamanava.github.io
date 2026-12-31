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

const NAV = [
  { key: "home", href: "/members/", icon: "⌂", label: "Home" },
  { key: "drive", href: "/members/google/drive", icon: "🗂", label: "Members Drive" },
  { key: "dashboard", href: "/members/dashboard", icon: "▤", label: "Responses dashboard" },
  { key: "site", href: "/", icon: "🌐", label: "Club website" },
  { key: "logout", href: "/members/logout", icon: "⎋", label: "Log out" },
];

const MARKER = "<!--MEMBERS_APP-->";

const STYLES = `<link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600;1,9..144,700&family=Work+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/css/members-app.css">`;

/* The navigation pane's area links. */
export function navLinks(active) {
  return NAV.map(
    (item) =>
      `<a class="db-navlink${item.key === active ? " is-active" : ""}${item.key === "logout" ? " is-logout" : ""}" href="${item.href}"${item.key === active ? ' aria-current="page"' : ""}><span class="ico" aria-hidden="true">${item.icon}</span>${item.label}</a>`
  ).join("");
}

/* The full screen, from menu bar to status bar. */
export function appFrame({
  heading,
  headingNote = "",
  active = "",
  email = "",
  toolbar = "",
  navExtra = "",
  content = "",
  status = "Ready",
  ok = true,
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
      <p class="db-nav-head">Members Area</p>
      <nav class="db-navlinks">${navLinks(active)}</nav>
      ${navExtra}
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
