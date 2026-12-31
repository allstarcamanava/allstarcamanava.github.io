/*
 * ========================================
 * Google Sign-In (name and email only)
 *
 * callback.js checks the email against GOOGLE_ALLOWED_EMAILS
 * and turns non-members away. Members are never asked for
 * access to their own Google Drive: the member folders are
 * read on the club's behalf by the club's "Members Drive
 * reader (website)" Apps Script (see drive.js). Asking only
 * for name and email means Google shows no "unverified app"
 * warnings.
 * ========================================
 */

const CALLBACK_URL =
  "https://allstarcamanava.org/members/google/callback";

const BASIC_SCOPES =
  "openid email profile";


export async function onRequest(context) {
  const { request, env } = context;

  const url = new URL(request.url);

  /* ========================================
     Which Step?
     ======================================== */

  const step = "basic";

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
