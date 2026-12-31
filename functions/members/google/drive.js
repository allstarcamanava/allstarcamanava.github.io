export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  /*
   * Folders are read on the club's behalf by the club's
   * "Members Drive reader (website)" Apps Script, so members
   * only sign in with Google (name and email) and never give
   * the website access to their own Drive.
   */

  /*
   * ========================================
   * Load Member Configuration
   * ========================================
   */

  const members = await loadMembers(
    request,
    env
  );

  if (!members) {
    return htmlResponse(
      "Configuration Error",
      `
        <h1>Configuration Error</h1>

        <p>
          The member access configuration could not be loaded.
        </p>
      `,
      500
    );
  }

  const activeMembers =
    members.filter(
      (member) =>
        member &&
        member.active !== false &&
        member.id &&
        Array.isArray(member.folders) &&
        member.folders.some(
          (folder) =>
            folder &&
            folder.id
        )
    );

  if (!activeMembers.length) {
    return htmlResponse(
      "No Member Access Configured",
      `
        <h1>Google Drive</h1>

        <p>
          No active member Drive folders have been configured yet.
        </p>
      `,
      500
    );
  }

  /*
   * ========================================
   * Identify Member From Google Account
   *
   * The authenticated Google email is stored
   * inside the signed member_session created
   * by callback.js.
   *
   * GOOGLE_MEMBER_MAP privately maps:
   *
   *   Google email → Member ID
   *
   * Folder IDs are authorization assignments,
   * not member identities.
   *
   * Therefore, the same Drive folder may
   * legitimately be assigned to multiple members.
   * ========================================
   */

  const memberSession =
    getCookie(
      request,
      "member_session"
    );

  const session =
    await verifyMemberSession(
      memberSession,
      env
    );

  if (!session || !session.google_email) {
    return htmlResponse(
      "Member Session Invalid",
      `
        <h1>Member Session Invalid</h1>

        <p>
          Your member session could not be verified.
        </p>

        <p>
          <a
            class="button"
            href="/members/google/login"
          >
            Sign in with Google
          </a>
        </p>
      `,
      401
    );
  }

  const googleEmail =
    session.google_email
      .trim()
      .toLowerCase();

  const memberMap =
    parseGoogleMemberMap(
      env.GOOGLE_MEMBER_MAP
    );

  const memberId =
    memberMap[googleEmail];

  if (!memberId) {
    return htmlResponse(
      "Member Assignment Not Found",
      `
        <h1>Member Assignment Not Found</h1>

        <p>
          Your Google account is authorized, but it has not been assigned
          to a member profile yet.
        </p>

        <p>
          Please contact the club administrator.
        </p>

        <p>
          <a href="/members/">
            Back to Members Area
          </a>
        </p>
      `,
      403
    );
  }

  const assignedMember =
    activeMembers.find(
      (member) =>
        String(member.id) ===
        String(memberId)
    );

  if (!assignedMember) {
    return htmlResponse(
      "Member Configuration Not Found",
      `
        <h1>Member Configuration Not Found</h1>

        <p>
          Your member account could not be matched
          to an active member configuration.
        </p>

        <p>
          Please contact the club administrator.
        </p>

        <p>
          <a href="/members/">
            Back to Members Area
          </a>
        </p>
      `,
      403
    );
  }

  /*
   * ========================================
   * Verify Drive Access
   *
   * Only folders assigned to this specific
   * member are considered.
   *
   * A shared folder may appear under multiple
   * members without creating a conflict.
   * ========================================
   */

  const configuredFolders =
    assignedMember.folders.filter(
      (folder) => folder && folder.id
    );

  const rootsResult =
    await clubDrive(env, {
      action: "roots",
      roots: configuredFolders.map(
        (folder) => String(folder.id)
      ),
    });

  if (!rootsResult.ok) {
    return clubDriveUnavailable(
      rootsResult
    );
  }

  const foundRoots = {};

  for (const root of rootsResult.roots || []) {
    if (root && root.ok) {
      foundRoots[String(root.id)] = root;
    }
  }

  const assignedFolders =
    configuredFolders
      .filter(
        (folder) =>
          foundRoots[String(folder.id)]
      )
      .map((folder) => ({
        configured: folder,
        folder: foundRoots[String(folder.id)],
      }));

  if (!assignedFolders.length) {
    const missing =
      configuredFolders
        .map(
          (folder) => `
            <li>
              <strong>${escapeHtml(folder.name || "Member folder")}</strong>:
              the club account can't open this folder, or it was moved or deleted.
            </li>
          `
        )
        .join("");

    return htmlResponse(
      "Folders Not Available",
      `
        <h1>Folders Not Available</h1>

        <p>
          Your member folders couldn't be opened right now.
        </p>

        <ul class="drive-problems">
          ${missing}
        </ul>

        <p>
          Please send this message to the club administrator.
        </p>

        <p>
          <a href="/members/">
            Back to Members Area
          </a>
        </p>
      `,
      404
    );
  }

  const assignedRootFolderIds =
    assignedFolders.map(
      (item) => item.configured.id
    );

  const requestedFolderId =
    url.searchParams.get("folder");

  /*
   * ========================================
   * Members Drive Landing Page
   * ========================================
   */

  if (!requestedFolderId) {
    const folderRows =
      assignedFolders
        .map(
          (item) => `
            <a
              class="drive-item folder"
              href="/members/google/drive?folder=${encodeURIComponent(item.configured.id)}"
            >
              <span class="icon">
                📁
              </span>

              <span class="item-name">
                ${escapeHtml(
                  item.configured.name ||
                  item.folder.name
                )}
              </span>

              <span class="arrow">
                ›
              </span>
            </a>
          `
        )
        .join("");

    return htmlResponse(
      "Google Drive",
      `
        <div class="drive-page">

          <div class="drive-header">

            <div>
              <p class="eyebrow">
                Members Area
              </p>

              <h1>
                Google Drive
              </h1>
            </div>

            <a
              class="members-link"
              href="/members/"
            >
              Members Area
            </a>

          </div>

          <p class="drive-welcome">
            Welcome, ${escapeHtml(
              assignedMember.first_name || "Member"
            )}.
          </p>

          <div class="folder-heading">

            <span class="folder-icon">
              📁
            </span>

            <div>

              <h2>
                Your Member Folders
              </h2>

              <p>
                Access your assigned member documents and resources.
              </p>

            </div>

          </div>

          <div class="drive-list">

            ${folderRows}

          </div>

          <p class="drive-note">
            Files open in Google Drive. If one won't open, make sure you're signed in to Google with the account the club shared it with.
          </p>

        </div>
      `
    );
  }

  /*
   * ========================================
   * Read The Requested Folder
   * (the club reader checks it is inside one
   * of this member's assigned folders)
   * ========================================
   */

  const folderResult =
    await clubDrive(env, {
      action: "folder",
      roots: assignedRootFolderIds.map(String),
      folder: requestedFolderId,
    });

  if (
    !folderResult.ok &&
    folderResult.error === "outside"
  ) {
    return htmlResponse(
      "Folder Not Available",
      `
        <h1>Folder Not Available</h1>

        <p>
          This folder is not part of your assigned
          members' Google Drive area.
        </p>

        <p>
          <a href="/members/google/drive">
            Back to Members Drive
          </a>
        </p>
      `,
      403
    );
  }

  if (!folderResult.ok || !folderResult.folder) {
    return clubDriveUnavailable(
      folderResult
    );
  }

  const folder =
    folderResult.folder;

  const files =
    Array.isArray(folderResult.items)
      ? folderResult.items
      : [];

  files.sort(
    (a, b) => {
      const aFolder =
        a.mimeType ===
        "application/vnd.google-apps.folder";

      const bFolder =
        b.mimeType ===
        "application/vnd.google-apps.folder";

      if (aFolder !== bFolder) {
        return aFolder ? -1 : 1;
      }

      return String(a.name).localeCompare(
        String(b.name),
        undefined,
        {
          sensitivity: "base",
        }
      );
    }
  );

  const parentFolder =
    folderResult.parent || null;

  /*
   * ========================================
   * Build File / Folder Rows
   * ========================================
   */

  const fileRows =
    files.length
      ? files
          .map(
            (file) => {
              const isFolder =
                file.mimeType ===
                "application/vnd.google-apps.folder";

              if (isFolder) {
                return `
                  <a
                    class="drive-item folder"
                    href="/members/google/drive?folder=${encodeURIComponent(file.id)}"
                  >
                    <span class="icon">
                      📁
                    </span>

                    <span class="item-name">
                      ${escapeHtml(file.name)}
                    </span>

                    <span class="arrow">
                      ›
                    </span>
                  </a>
                `;
              }

              return `
                <a
                  class="drive-item file"
                  href="${escapeHtml(file.webViewLink || "#")}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span class="icon">
                    ${getFileIcon(file.mimeType)}
                  </span>

                  <span class="item-name">
                    ${escapeHtml(file.name)}
                  </span>

                  <span class="external">
                    ↗
                  </span>
                </a>
              `;
            }
          )
          .join("")
      : `
          <div class="empty">
            This folder is currently empty.
          </div>
        `;

  /*
   * ========================================
   * Render Folder
   * ========================================
   */

  return htmlResponse(
    "Google Drive",
    `
      <div class="drive-page">

        <div class="drive-header">

          <div>
            <p class="eyebrow">
              Members Area
            </p>

            <h1>
              Google Drive
            </h1>
          </div>

          <a
            class="members-link"
            href="/members/"
          >
            Members Area
          </a>

        </div>

        <p class="drive-welcome">
          Welcome, ${escapeHtml(
            assignedMember.first_name || "Member"
          )}.
        </p>

        <a
          class="back-link"
          href="/members/google/drive"
        >
          ← My Member Folders
        </a>

        <div class="folder-heading">

          <span class="folder-icon">
            📁
          </span>

          <div>

            <h2>
              ${escapeHtml(folder.name)}
            </h2>

            <p>
              Member documents and resources.
            </p>

          </div>

        </div>

        <div class="drive-list">

          ${
            parentFolder
              ? `
                <a
                  class="drive-item folder"
                  href="/members/google/drive?folder=${encodeURIComponent(parentFolder.id)}"
                >
                  <span class="icon">
                    ↩️
                  </span>

                  <span class="item-name">
                    Back to parent folder
                  </span>

                  <span class="arrow">
                    ›
                  </span>
                </a>
              `
              : ""
          }

          ${fileRows}

        </div>

        <p class="drive-note">
          Files open in Google Drive. If one won't open, make sure you're signed in to Google with the account the club shared it with.
        </p>

      </div>
    `
  );
}

/*
 * ========================================
 * Load Members
 * ========================================
 */

async function loadMembers(
  request,
  env
) {
  if (
    !env.ASSETS ||
    typeof env.ASSETS.fetch !==
      "function"
  ) {
    return null;
  }

  const dataUrl =
    new URL(
      "/members-data.json",
      request.url
    );

  const response =
    await env.ASSETS.fetch(
      new Request(
        dataUrl.toString()
      )
    );

  if (!response.ok) {
    return null;
  }

  try {
    const data =
      await response.json();

    return Array.isArray(
      data.members
    )
      ? data.members
      : null;
  } catch {
    return null;
  }
}

/*
 * ========================================
 * Club Drive Reader
 *
 * Asks the club's "Members Drive reader (website)"
 * Apps Script for folder names and links. Needs two
 * Cloudflare settings: CLUB_DRIVE_URL (the script's
 * web app address) and CLUB_DRIVE_KEY (its secret key).
 * ========================================
 */

async function clubDrive(env, payload) {
  const missing = ["CLUB_DRIVE_KEY"].filter((name) => !String(env[name] || "").trim());
  if (missing.length) {
    return { ok: false, error: "notConfigured", missing };
  }

  try {
    const response =
      await fetch(clubDriveUrl(env), {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8",
        },
        body: JSON.stringify({
          ...payload,
          key: String(env.CLUB_DRIVE_KEY).trim(),
        }),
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

function clubDriveUnavailable(result) {
  const reason =
    String((result && result.error) || "");

  const message =
    reason === "notConfigured"
      ? "The Members Drive hasn't been connected to the club's Google account yet."
      : reason === "denied"
        ? "The website's key for the club's Google Drive doesn't match."
        : "The club's Google Drive couldn't be reached right now. Please try again in a few minutes.";

  return htmlResponse(
    "Google Drive Unavailable",
    `
      <h1>Google Drive</h1>

      <p>
        ${escapeHtml(message)}
      </p>

      <p>
        If this continues, send this message to the club administrator.
        <span class="drive-code">(${escapeHtml(reason || "error")}${result && result.missing ? ": missing " + escapeHtml(result.missing.join(" and ")) : ""})</span>
      </p>

      <p>
        <a href="/members/">
          Back to Members Area
        </a>
      </p>
    `,
    reason === "notConfigured" ? 503 : 502
  );
}

/*
 * ========================================
 * File Icons
 * ========================================
 */

function getFileIcon(
  mimeType
) {
  if (
    mimeType ===
    "application/pdf"
  ) {
    return "📕";
  }

  if (
    mimeType ===
      "application/vnd.google-apps.document" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "📄";
  }

  if (
    mimeType ===
      "application/vnd.google-apps.spreadsheet" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    return "📊";
  }

  if (
    mimeType ===
      "application/vnd.google-apps.presentation" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    return "📽️";
  }

  if (
    mimeType.startsWith(
      "image/"
    )
  ) {
    return "🖼️";
  }

  if (
    mimeType.startsWith(
      "video/"
    )
  ) {
    return "🎬";
  }

  if (
    mimeType.startsWith(
      "audio/"
    )
  ) {
    return "🎵";
  }

  if (
    mimeType ===
    "application/zip"
  ) {
    return "🗜️";
  }

  return "📄";
}

/*
 * ========================================
 * Cookie Helper
 * ========================================
 */

function getCookie(
  request,
  name
) {
  const cookieHeader =
    request.headers.get(
      "Cookie"
    );

  if (!cookieHeader) {
    return null;
  }

  const cookies =
    cookieHeader.split(";");

  for (
    const cookie of cookies
  ) {
    const [
      key,
      ...valueParts
    ] =
      cookie.trim().split("=");

    if (
      key === name
    ) {
      return decodeURIComponent(
        valueParts.join("=")
      );
    }
  }

  return null;
}

/*
 * ========================================
 * Verify Member Session
 *
 * The session is created and signed by
 * members/google/callback.js.
 * ========================================
 */

async function verifyMemberSession(
  sessionCookie,
  env
) {
  if (
    !sessionCookie ||
    !env.MEMBER_PASSWORD
  ) {
    return null;
  }

  const parts =
    sessionCookie.split(".");

  if (parts.length !== 2) {
    return null;
  }

  const [
    payload,
    signature,
  ] = parts;

  const valid =
    await verifySignature(
      payload,
      signature,
      env.MEMBER_PASSWORD
    );

  if (!valid) {
    return null;
  }

  try {
    const decoded =
      new TextDecoder().decode(
        base64UrlDecode(
          payload
        )
      );

    const session =
      JSON.parse(decoded);

    if (
      !session ||
      !session.exp ||
      Date.now() >=
        Number(session.exp)
    ) {
      return null;
    }

    if (
      session.username !==
      env.MEMBER_USERNAME
    ) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

/*
 * ========================================
 * Parse Private Google Member Map
 *
 * Format:
 *
 * email@example.com=member-id
 *
 * Multiple entries may be separated
 * by commas.
 * ========================================
 */

function parseGoogleMemberMap(
  value
) {
  const map = {};

  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    return map;
  }

  for (
    const line of value.split(",")
  ) {
    const separator =
      line.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const email =
      line
        .slice(
          0,
          separator
        )
        .trim()
        .toLowerCase();

    const memberId =
      line
        .slice(
          separator + 1
        )
        .trim();

    if (
      email &&
      memberId
    ) {
      map[email] =
        memberId;
    }
  }

  return map;
}

/*
 * ========================================
 * Verify HMAC Signature
 * ========================================
 */

async function verifySignature(
  value,
  signature,
  secret
) {
  if (
    !value ||
    !signature ||
    !secret
  ) {
    return false;
  }

  try {
    const key =
      await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(
          secret
        ),
        {
          name: "HMAC",
          hash: "SHA-256",
        },
        false,
        [
          "verify",
        ]
      );

    return await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(
        signature
      ),
      new TextEncoder().encode(
        value
      )
    );
  } catch {
    return false;
  }
}

/*
 * ========================================
 * Base64 URL Decode
 * ========================================
 */

function base64UrlDecode(
  value
) {
  const padded =
    value
      .replace(
        /-/g,
        "+"
      )
      .replace(
        /_/g,
        "/"
      )
      .padEnd(
        value.length +
          (
            (
              4 -
              (
                value.length %
                4
              )
            ) %
            4
          ),
        "="
      );

  const binary =
    atob(padded);

  const bytes =
    new Uint8Array(
      binary.length
    );

  for (
    let i = 0;
    i < binary.length;
    i++
  ) {
    bytes[i] =
      binary.charCodeAt(i);
  }

  return bytes;
}

/*
 * ========================================
 * HTML Response
 *
 * This is the important change:
 * Cloudflare-generated Drive pages now
 * use the same site shell as the Jekyll
 * pages, including:
 *
 * - Site header
 * - Main navigation
 * - Members Area
 * - Logout
 * - Search
 * - Footer
 * - Google Fonts
 * - Favicon
 * - Google Analytics
 * - Shared site stylesheet
 * - Mobile navigation
 * ========================================
 */

function htmlResponse(
  title,
  content,
  status = 200
) {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">

<head>

  <meta charset="UTF-8">

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  >

  <meta
    name="theme-color"
    content="#00cccc"
  >

  <link
    rel="icon"
    type="image/png"
    href="/assets/Club_logo.png"
  >

  <title>
    ${escapeHtml(title)}
  </title>

  <!-- Google Analytics -->
  <script
    async
    src="https://www.googletagmanager.com/gtag/js?id=G-HPTE0Z5MEC"
  ></script>

  <script>
    window.dataLayer = window.dataLayer || [];

    function gtag() {
      dataLayer.push(arguments);
    }

    gtag("js", new Date());

    gtag(
      "config",
      "G-HPTE0Z5MEC"
    );
  </script>

  <!-- Google Fonts -->
  <link
    rel="preconnect"
    href="https://fonts.googleapis.com"
  >

  <link
    rel="preconnect"
    href="https://fonts.gstatic.com"
    crossorigin
  >

  <link
    href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Work+Sans:wght@400;500;600;700&display=swap"
    rel="stylesheet"
  >

  <!-- Main Site Styles -->
  <link
    rel="stylesheet"
    href="/assets/css/style.css"
  >

  <style>

    /*
     * ========================================
     * Drive Page Specific Styles
     * ========================================
     */

    .drive-problems {
      margin: 0 0 20px;
      padding-left: 20px;
      line-height: 1.6;
    }

    .drive-problems li {
      margin-bottom: 8px;
    }

    .drive-code {
      color: #607577;
      font-size: 13px;
    }

    .drive-page {
      width: min(
        100% - 32px,
        1160px
      );

      margin: 40px auto;
    }

    .drive-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      margin-bottom: 24px;
    }

    .eyebrow {
      margin: 0 0 6px;
      color: var(--dark, #049393);
      font-size: 13px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .drive-page h1 {
      margin: 0;
      font-family: "Fraunces", Georgia, serif;
      font-size: 36px;
      line-height: 1.1;
    }

    .members-link {
      padding: 10px 15px;
      border: 1px solid var(--line, #cfeaea);
      border-radius: 9px;
      background: white;
      color: var(--dark, #049393);
      text-decoration: none;
      font-weight: 600;
    }

    .members-link:hover {
      background: var(--paper-alt, #eaf6f6);
    }

    .drive-welcome {
      margin: -8px 0 20px;
      color: #607577;
    }

    .back-link {
      display: inline-block;
      margin-bottom: 20px;
      color: var(--dark, #049393);
      text-decoration: none;
      font-weight: 600;
    }

    .back-link:hover {
      text-decoration: underline;
    }

    .folder-heading {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 20px;
    }

    .folder-icon {
      font-size: 36px;
      line-height: 1;
    }

    .folder-heading h2 {
      margin: 0 0 4px;
      font-family: "Fraunces", Georgia, serif;
      font-size: 24px;
    }

    .folder-heading p {
      margin: 0;
      color: #607577;
    }

    .drive-list {
      overflow: hidden;
      background: white;
      border: 1px solid var(--line, #cfeaea);
      border-radius: 14px;
    }

    .drive-item {
      display: flex;
      align-items: center;
      gap: 14px;
      min-height: 64px;
      padding: 12px 18px;
      color: inherit;
      text-decoration: none;
      border-bottom: 1px solid var(--paper-alt, #eaf6f6);
    }

    .drive-item:last-child {
      border-bottom: 0;
    }

    .drive-item:hover {
      background: var(--paper, #f6fbfb);
    }

    .icon {
      width: 28px;
      flex: 0 0 28px;
      text-align: center;
      font-size: 22px;
    }

    .item-name {
      flex: 1;
      overflow-wrap: anywhere;
    }

    .arrow,
    .external {
      color: var(--dark, #049393);
      font-size: 22px;
    }

    .empty {
      padding: 40px 20px;
      text-align: center;
      color: #607577;
    }

    .drive-note {
      margin-top: 16px;
      color: #607577;
      font-size: 13px;
    }

    .button {
      display: inline-block;
      padding: 11px 18px;
      background: var(--dark, #049393);
      color: white;
      border-radius: 9px;
      text-decoration: none;
      font-weight: 600;
    }

    .button:hover {
      background: var(--tiffany, #00cccc);
      color: var(--ink, #0b2b2e);
    }

    /*
     * ========================================
     * Site Navigation
     * ========================================
     */

    .drive-site-nav {
      width: 100%;
    }

    .drive-site-nav .nav-inner {
      width: min(
        100% - 32px,
        1160px
      );

      margin: 0 auto;
    }

    .drive-site-nav .brand {
      text-decoration: none;
      color: inherit;
    }

    .drive-site-nav .brand span {
      display: flex;
      flex-direction: column;
    }

    .drive-site-nav .brand small {
      margin-top: 2px;
    }

    .drive-site-nav .nav-links {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .drive-site-nav .nav-links a {
      text-decoration: none;
    }

    /*
     * ========================================
     * Mobile Navigation
     * ========================================
     */

    @media (max-width: 600px) {

      .drive-page {
        width: min(
          100% - 24px,
          1160px
        );

        margin: 24px auto;
      }

      .drive-header {
        align-items: flex-start;
        flex-direction: column;
      }

      .drive-page h1 {
        font-size: 28px;
      }

      .folder-heading {
        align-items: flex-start;
      }

    }

  </style>

</head>

<body>

  <!--
   * ========================================
   * Site Header
   * ========================================
   -->

  <header class="site-nav drive-site-nav">

    <div class="nav-inner">

      <a
        href="/"
        class="brand"
      >
        <span>
          Rotary E-Club of All Star CAMANAVA
          <small>
            Service Above Self
          </small>
        </span>
      </a>

      <nav aria-label="Main navigation">

        <ul
          class="nav-links"
          id="navLinks"
        >

          <li>
            <a href="/">
              Home
            </a>
          </li>

          <li>
            <a href="/about/">
              About
            </a>
          </li>

          <li>
            <a href="/explore/">
              Explore
            </a>
          </li>

          <li>
            <a href="/partners/">
              Partners
            </a>
          </li>

          <li>
            <a href="/contact/">
              Contact
            </a>
          </li>

          <li>
            <a href="/members/">
              Members Area
            </a>
          </li>

          <li>
            <a href="/members/logout">
              Logout
            </a>
          </li>

          <li>
            <a
              href="/search/"
              class="nav-search"
              aria-label="Search"
            >
              <span>
                Search
              </span>

              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle
                  cx="11"
                  cy="11"
                  r="7"
                ></circle>

                <line
                  x1="16.65"
                  y1="16.65"
                  x2="21"
                  y2="21"
                ></line>
              </svg>

            </a>
          </li>

        </ul>

      </nav>

      <button
        class="nav-toggle"
        id="navToggle"
        type="button"
        aria-label="Toggle navigation"
        aria-expanded="false"
        aria-controls="navLinks"
      >
        <span></span>
      </button>

    </div>

  </header>

  <!--
   * ========================================
   * Main Content
   * ========================================
   -->

  <main id="app">

    ${content}

  </main>

  <!--
   * ========================================
   * Site Footer
   * ========================================
   -->

  <!--
   * ========================================
   * Mobile Navigation + Footer Year
   * ========================================
   -->

  <script>
    (function() {
      "use strict";

      var navLinks =
        document.getElementById(
          "navLinks"
        );

      var navToggle =
        document.getElementById(
          "navToggle"
        );

      if (
        navToggle &&
        navLinks
      ) {
        navToggle.addEventListener(
          "click",
          function() {

            var isOpen =
              navLinks.classList.toggle(
                "open"
              );

            navToggle.classList.toggle(
              "open",
              isOpen
            );

            navToggle.setAttribute(
              "aria-expanded",
              isOpen
                ? "true"
                : "false"
            );

          }
        );
      }

    })();
  </script>

  <script src="/assets/js/youtube-lightbox.js"></script>

</body>

</html>`,
    {
      status,
      headers: {
        "Content-Type":
          "text/html; charset=UTF-8",

        "Cache-Control":
          "private, no-store",
      },
    }
  );
}

/*
 * ========================================
 * HTML Escape
 * ========================================
 */

function escapeHtml(
  value
) {
  return String(
    value ?? ""
  )
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );
}

/* The club's "Members Drive reader (website)" web app. A CLUB_DRIVE_URL
   setting in Cloudflare overrides it; the address itself is not secret
   (every request still needs CLUB_DRIVE_KEY). */
function clubDriveUrl(env) {
  return String(env.CLUB_DRIVE_URL || "").trim() ||
    "https://script.google.com/macros/s/AKfycbwXntYuD4sdywema76u6XFOZDYdz-ly7sCDw0Bruk18MiHlwJDt6ezy04ipF7XnYzEr/exec";
}
