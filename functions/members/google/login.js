/*
 * ========================================
 * Google Sign-In — Two Steps
 *
 * Step 1 ("basic"): sign in with name and email only.
 *   callback.js checks the email against GOOGLE_ALLOWED_EMAILS.
 *   Non-members are turned away here. Because this step asks
 *   only for basic profile access, it does not count toward
 *   Google's 100-user cap for unverified apps.
 *
 * Step 2 ("drive"): approved members only are then asked for
 *   read-only Google Drive access, for the same Google account.
 *
 * A member who already has a valid Google member session
 * (for example, whose 1-hour Drive access ran out) goes
 * straight to step 2.
 * ========================================
 */

const CALLBACK_URL =
  "https://allstarcamanava.org/members/google/callback";

const BASIC_SCOPES =
  "openid email profile";

const DRIVE_SCOPES =
  "openid email https://www.googleapis.com/auth/drive.readonly";

export async function onRequest(context) {
  const { request, env } = context;

  const url = new URL(request.url);

  /* ========================================
     Which Step?
     ======================================== */

  const session =
    await verifyMemberSession(
      getCookie(request, "member_session"),
      env
    );

  const memberEmail =
    session && session.google_email
      ? String(session.google_email)
      : "";

  const step =
    memberEmail ? "drive" : "basic";

  /* ========================================
     Signed State (remembers the step)
     ======================================== */

  const state =
    `${crypto.randomUUID()}~${step}`;

  const signature = await sign(
    state,
    env.GOOGLE_STATE_SECRET
  );

  const signedState = `${state}.${signature}`;

  /* ========================================
     Google Authorization Request
     ======================================== */

  const googleUrl = new URL(
    "https://accounts.google.com/o/oauth2/v2/auth"
  );

  googleUrl.searchParams.set(
    "client_id",
    env.GOOGLE_CLIENT_ID
  );

  googleUrl.searchParams.set(
    "redirect_uri",
    CALLBACK_URL
  );

  googleUrl.searchParams.set(
    "response_type",
    "code"
  );

  googleUrl.searchParams.set(
    "state",
    signedState
  );

  if (step === "drive") {
    googleUrl.searchParams.set(
      "scope",
      DRIVE_SCOPES
    );

    // Keep the permissions the member already gave,
    // and use the same Google account without asking again.
    googleUrl.searchParams.set(
      "include_granted_scopes",
      "true"
    );

    googleUrl.searchParams.set(
      "login_hint",
      memberEmail
    );
  } else {
    googleUrl.searchParams.set(
      "scope",
      BASIC_SCOPES
    );

    // Let people pick the right account when several
    // Google accounts are signed in to the browser.
    googleUrl.searchParams.set(
      "prompt",
      "select_account"
    );
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: googleUrl.toString(),
      "Set-Cookie":
        `google_oauth_state=${encodeURIComponent(
          signedState
        )}; ` +
        "Domain=allstarcamanava.org; " +
        "Path=/; " +
        "Max-Age=600; " +
        "HttpOnly; Secure; SameSite=Lax",
    },
  });
}

/* ========================================
   Cookie Helper
   ======================================== */

function getCookie(request, name) {
  const cookieHeader =
    request.headers.get("Cookie");

  if (!cookieHeader) {
    return null;
  }

  for (const cookie of cookieHeader.split(";")) {
    const [key, ...value] =
      cookie.trim().split("=");

    if (key === name) {
      return decodeURIComponent(
        value.join("=")
      );
    }
  }

  return null;
}

/* ========================================
   Verify Member Session
   (same format as callback.js and drive.js)
   ======================================== */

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

  const [payload, signature] = parts;

  const valid = await verifySignature(
    payload,
    signature,
    env.MEMBER_PASSWORD
  );

  if (!valid) {
    return null;
  }

  try {
    const session = JSON.parse(
      new TextDecoder().decode(
        base64UrlDecode(payload)
      )
    );

    if (
      !session ||
      !session.exp ||
      Date.now() >= Number(session.exp) ||
      session.username !== env.MEMBER_USERNAME
    ) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

/* ========================================
   Signing Helpers
   ======================================== */

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );

  return base64UrlEncode(
    new Uint8Array(signature)
  );
}

async function verifySignature(
  value,
  signature,
  secret
) {
  if (!value || !signature || !secret) {
    return false;
  }

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      {
        name: "HMAC",
        hash: "SHA-256",
      },
      false,
      ["verify"]
    );

    return await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(signature),
      new TextEncoder().encode(value)
    );
  } catch {
    return false;
  }
}

function base64UrlEncode(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(value) {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(
      value.length + ((4 - (value.length % 4)) % 4),
      "="
    );

  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}
