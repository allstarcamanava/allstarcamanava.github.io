export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  /* ========================================
     Google OAuth Error
     ======================================== */

  if (error) {
    return new Response(
      `<h1>Google Sign-In Cancelled</h1>
       <p>You can close this page and try again.</p>
       <p><a href="/members/login">Back to Members Login</a></p>`,
      {
        status: 400,
        headers: {
          "Content-Type": "text/html; charset=UTF-8",
        },
      }
    );
  }

  if (!code || !returnedState) {
    return new Response(
      "Missing Google OAuth response.",
      { status: 400 }
    );
  }

  /* ========================================
     Verify OAuth State Cookie
     ======================================== */

  const stateCookie = getCookie(
    request,
    "google_oauth_state"
  );

  if (
    !stateCookie ||
    decodeURIComponent(stateCookie) !== returnedState
  ) {
    return new Response(
      "Invalid OAuth state.",
      { status: 403 }
    );
  }

  const stateParts = returnedState.split(".");

  if (stateParts.length !== 2) {
    return new Response(
      "Invalid OAuth state.",
      { status: 403 }
    );
  }

  const [state, signature] = stateParts;

  // login.js puts the sign-in step after "~":
  // "basic" (name and email only) or "drive" (Drive access).
  const step =
    state.split("~")[1] === "drive"
      ? "drive"
      : "basic";

  const validState = await verifySignature(
    state,
    signature,
    env.GOOGLE_STATE_SECRET
  );

  if (!validState) {
    return new Response(
      "Invalid OAuth state signature.",
      { status: 403 }
    );
  }

  /* ========================================
     Exchange Authorization Code
     ======================================== */

  const tokenResponse = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri:
          "https://allstarcamanava.org/members/google/callback",
        grant_type: "authorization_code",
      }),
    }
  );

  if (!tokenResponse.ok) {
    return new Response(
      "Google token exchange failed.",
      { status: 502 }
    );
  }

  const tokens = await tokenResponse.json();

  if (!tokens.access_token) {
    return new Response(
      "Google did not return an access token.",
      { status: 502 }
    );
  }

  /* ========================================
     Get Authenticated Google Account
     ======================================== */

  const userResponse = await fetch(
    "https://www.googleapis.com/oauth2/v3/userinfo",
    {
      headers: {
        Authorization:
          `Bearer ${tokens.access_token}`,
      },
    }
  );

  if (!userResponse.ok) {
    return new Response(
      "Unable to verify the Google account.",
      { status: 502 }
    );
  }

  const googleUser = await userResponse.json();

  const googleEmail =
    typeof googleUser.email === "string"
      ? googleUser.email.trim().toLowerCase()
      : "";

  const emailVerified =
    googleUser.email_verified === true;

  if (!googleEmail || !emailVerified) {
    return new Response(
      `<h1>Google Account Not Verified</h1>
       <p>The Google account could not be verified.</p>
       <p><a href="/members/login">Back to Members Login</a></p>`,
      {
        status: 403,
        headers: {
          "Content-Type": "text/html; charset=UTF-8",
        },
      }
    );
  }

  /* ========================================
     Check Approved Google Accounts
     ======================================== */

  const allowedEmails = (
    env.GOOGLE_ALLOWED_EMAILS || ""
  )
    .split(",")
    .map((email) =>
      email.trim().toLowerCase()
    )
    .filter(Boolean);

  if (!allowedEmails.includes(googleEmail)) {
    return new Response(
      `<h1>Access Denied</h1>
       <p>
         This Google account is not authorized
         to access the Members Area.
       </p>
       <p>
         Please use an approved member account.
       </p>
       <p>
         <a href="/members/login">
           Back to Members Login
         </a>
       </p>`,
      {
        status: 403,
        headers: {
          "Content-Type": "text/html; charset=UTF-8",
        },
      }
    );
  }

  /* ========================================
     Clear OAuth State Cookie
     (same Domain and Path it was set with)
     ======================================== */

  const clearStateCookie =
    "google_oauth_state=; " +
    "Domain=allstarcamanava.org; " +
    "Path=/; " +
    "Max-Age=0; " +
    "HttpOnly; Secure; SameSite=Lax";

  /* ========================================
     Step 1: Approved Member Signed In
     (name and email only)

     Create the member session, then ask for
     Google Drive access in step 2.
     ======================================== */

  if (step === "basic") {
    const memberSession =
      await createMemberSession(
        googleEmail,
        env
      );

    const headers = new Headers();

    headers.set(
      "Location",
      "/members/google/login"
    );

    headers.append(
      "Set-Cookie",
      memberSessionCookie(memberSession)
    );

    headers.append(
      "Set-Cookie",
      clearStateCookie
    );

    return new Response(null, {
      status: 302,
      headers,
    });
  }

  /* ========================================
     Step 2: Google Drive Access

     It must be the same Google account that
     signed in during step 1.
     ======================================== */

  const existingSession =
    await verifyMemberSession(
      getCookie(request, "member_session"),
      env
    );

  if (
    !existingSession ||
    String(existingSession.google_email || "")
      .toLowerCase() !== googleEmail
  ) {
    return htmlPage(
      "Different Google Account",
      `<h1>Different Google Account</h1>
       <p>
         Google Drive access was given with a different Google account
         from the one you signed in with.
       </p>
       <p>
         <a href="/members/logout">Sign out</a> and sign in again,
         choosing the same account both times.
       </p>`,
      403,
      [clearStateCookie]
    );
  }

  const grantedScopes =
    String(tokens.scope || "").split(" ");

  if (
    !grantedScopes.includes(
      "https://www.googleapis.com/auth/drive.readonly"
    )
  ) {
    return htmlPage(
      "Google Drive Permission Needed",
      `<h1>Google Drive Permission Needed</h1>
       <p>
         You're signed in, but Google Drive access wasn't allowed,
         so your member folders can't be shown.
       </p>
       <p>
         <a href="/members/google/login">Try again</a>
         and tick the <strong>Google Drive</strong> box on Google's screen.
       </p>
       <p>
         <a href="/members/">Go to the Members Area without Drive</a>
       </p>`,
      403,
      [clearStateCookie]
    );
  }

  /* ========================================
     Store Google Access Token
     ======================================== */

  const maxAge = Math.min(
    Number(tokens.expires_in || 3600),
    3600
  );

  const googleAccessCookie =
    `google_access_token=${encodeURIComponent(
      tokens.access_token
    )}; ` +
    `Path=/members; ` +
    `Max-Age=${maxAge}; ` +
    "HttpOnly; Secure; SameSite=Lax";

  const headers = new Headers();

  headers.set(
    "Location",
    "/members/"
  );

  headers.append(
    "Set-Cookie",
    googleAccessCookie
  );

  headers.append(
    "Set-Cookie",
    clearStateCookie
  );

  return new Response(null, {
    status: 302,
    headers,
  });
}

/* ========================================
   Member Session
   (8 hours, signed with MEMBER_PASSWORD)
   ======================================== */

async function createMemberSession(
  googleEmail,
  env
) {
  const payload = base64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        username: env.MEMBER_USERNAME,
        google_email: googleEmail,
        exp: Date.now() + 8 * 60 * 60 * 1000,
      })
    )
  );

  const memberSignature = await sign(
    payload,
    env.MEMBER_PASSWORD
  );

  return `${payload}.${memberSignature}`;
}

function memberSessionCookie(memberSession) {
  return (
    `member_session=${memberSession}; ` +
    "Path=/members; " +
    "Max-Age=28800; " +
    "HttpOnly; Secure; SameSite=Lax"
  );
}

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

/* ========================================
   Simple HTML Page
   ======================================== */

function htmlPage(
  title,
  body,
  status,
  cookies = []
) {
  const headers = new Headers({
    "Content-Type": "text/html; charset=UTF-8",
  });

  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }

  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — Rotary E-Club of All Star CAMANAVA</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      font-family: Arial, sans-serif;
      background: #f6fbfb;
      color: #0b2b2e;
    }

    main {
      max-width: 480px;
      padding: 36px;
      background: white;
      border: 1px solid #cfeaea;
      border-radius: 16px;
      box-shadow: 0 12px 40px rgba(11, 43, 46, 0.10);
      line-height: 1.6;
    }

    h1 {
      margin-top: 0;
      font-size: 24px;
    }

    a {
      color: #049393;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <main>
    ${body}
    <p><a href="/">Back to homepage</a></p>
  </main>
</body>
</html>`,
    {
      status,
      headers,
    }
  );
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

  const cookies =
    cookieHeader.split(";");

  for (const cookie of cookies) {
    const [key, ...value] =
      cookie.trim().split("=");

    if (key === name) {
      return value.join("=");
    }
  }

  return null;
}

/* ========================================
   Signature Verification
   ======================================== */

async function verifySignature(
  value,
  signature,
  secret
) {
  const expected =
    await sign(value, secret);

  return timingSafeEqual(
    signature,
    expected
  );
}

/* ========================================
   HMAC Signature
   ======================================== */

async function sign(value, secret) {
  const key =
    await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      {
        name: "HMAC",
        hash: "SHA-256",
      },
      false,
      ["sign"]
    );

  const signature =
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(value)
    );

  return base64UrlEncode(
    new Uint8Array(signature)
  );
}

/* ========================================
   Base64 URL Encoding
   ======================================== */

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

/* ========================================
   Timing-Safe Comparison
   ======================================== */

function timingSafeEqual(a, b) {
  if (a.length !== b.length) {
    return false;
  }

  let result = 0;

  for (let i = 0; i < a.length; i++) {
    result |=
      a.charCodeAt(i) ^
      b.charCodeAt(i);
  }

  return result === 0;
}