import { appFrame, navPane, sitePage } from "../_shell.js";

/*
 * Pages are drawn by htmlResponse() as a plain description,
 * then shown inside the website's own header and footer here.
 */
export async function onRequest(context) {
  const result = await handleDrive(context);

  if (result && result.membersPage) {
    const { title, content, status, email, tree } = result.membersPage;

    const officer = String(context.env.DASHBOARD_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .includes(String(email || "").trim().toLowerCase()) && !!email;

    return sitePage(context.env, context.request, {
      title,
      status,
      body: appFrame({
        heading: "Members Drive",
        active: "drive",
        email,
        status: status >= 400 ? "Something needs attention" : "Ready",
        ok: status < 400,
        content,
        nav: navPane({
          active: "drive",
          officer,
          roots: tree ? tree.roots : null,
          current: tree ? tree.current : "",
          parent: tree ? tree.parent || "" : "",
          open: tree ? tree.open : [],
        }),
      }),
    });
  }

  return result;
}

async function handleDrive(context) {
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

  /* The member's folders, for the navigation pane. */
  const treeRoots =
    assignedFolders.map((item) => ({
      id: String(item.configured.id),
      name: item.configured.name || item.folder.name || "Folder",
    }));

  /*
   * ========================================
   * Folder Tree (navigation pane)
   *
   *   ?tree=roots     the member's folders
   *   ?tree=FOLDERID  the subfolders of a folder
   *                   (inside the member's folders)
   * ========================================
   */

  const treeFolderId =
    url.searchParams.get("tree");

  if (treeFolderId) {
    const treeHeaders = {
      "Content-Type": "application/json; charset=UTF-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    };

    if (treeFolderId === "roots") {
      return new Response(
        JSON.stringify({ ok: true, folders: treeRoots }),
        { headers: treeHeaders }
      );
    }

    const treeResult =
      await clubDrive(env, {
        action: "folder",
        roots: assignedRootFolderIds.map(String),
        folder: treeFolderId,
      });

    if (!treeResult.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: treeResult.error || "error" }),
        { headers: treeHeaders }
      );
    }

    const subfolders =
      (Array.isArray(treeResult.items) ? treeResult.items : [])
        .filter(
          (item) =>
            item &&
            item.mimeType === "application/vnd.google-apps.folder"
        )
        .map((item) => ({
          id: String(item.id),
          name: String(item.name || "Folder"),
        }))
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
        );

    return new Response(
      JSON.stringify({ ok: true, folders: subfolders }),
      { headers: treeHeaders }
    );
  }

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
      `,
      200,
      session.google_email,
      { roots: treeRoots, current: "", open: [] }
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
    `,
    200,
    session.google_email,
    {
      roots: treeRoots,
      current: String(folder.id || requestedFolderId),
      parent: parentFolder && parentFolder.id ? String(parentFolder.id) : "",
      open: [
        folderResult.root,
        parentFolder && parentFolder.id,
        folder.id || requestedFolderId,
      ].filter(Boolean).map(String),
    }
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
  status = 200,
  email = "",
  tree = null
) {
  /*
   * Every Members Drive page uses the shared Members Area
   * screen (see functions/members/_shell.js), drawn by
   * onRequest(). Short messages (errors, setup notes) are
   * shown in a group box.
   */
  const body = content.includes('class="drive-page"')
    ? content
    : `<section class="db-group ma-page">
        <h2 class="db-group-head">Members Drive</h2>
        <div class="db-group-body">${content}</div>
      </section>`;

  return {
    membersPage: { title, content: body, status, email, tree },
  };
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
