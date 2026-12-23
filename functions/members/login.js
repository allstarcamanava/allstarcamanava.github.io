export async function onRequest(context) {
  const { request, env } = context;

  console.log("MEMBER_USERNAME available:", !!env.MEMBER_USERNAME);
  console.log(
    "MEMBER_USERNAME length:",
    env.MEMBER_USERNAME?.length ?? 0
  );

  const url = new URL(request.url);

  if (request.method === "GET") {
    return showLoginPage(url);
  }

  if (request.method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: {
        Allow: "GET, POST",
      },
    });
  }

  const form = await request.formData();

  const username = form.get("username");
  const password = form.get("password");

  if (
    typeof username !== "string" ||
    typeof password !== "string"
  ) {
    return showLoginPage(
      url,
      "Please enter your username and password."
    );
  }

  if (!env.MEMBER_USERNAME) {
    return showLoginPage(
      url,
      "Diagnostic: MEMBER_USERNAME secret is not available to the Function."
    );
  }

  if (username !== env.MEMBER_USERNAME) {
    return showLoginPage(
      url,
      "Diagnostic: MEMBER_USERNAME exists, but its value does not match."
    );
  }

  if (password !== env.MEMBER_PASSWORD) {
    return showLoginPage(
      url,
      "Diagnostic: username matches, but password does not match."
    );
  }

  const next = getSafeNext(url.searchParams.get("next"));

  const payload = base64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        username,
        exp: Date.now() + 8 * 60 * 60 * 1000,
      })
    )
  );

  const signature = await sign(
    payload,
    env.MEMBER_PASSWORD
  );

  const session = `${payload}.${signature}`;

  return new Response(null, {
    status: 302,
    headers: {
      Location: next,
      "Set-Cookie":
        `member_session=${session}; ` +
        "Path=/members; " +
        "Max-Age=28800; " +
        "HttpOnly; " +
        "Secure; " +
        "SameSite=Lax",
    },
  });
}

function showLoginPage(url, error = "") {
  const next = getSafeNext(url.searchParams.get("next"));

  const errorHtml = error
    ? `<div class="error">${escapeHtml(error)}</div>`
    : "";

  const googleLoginUrl =
    `/members/google/login?next=${encodeURIComponent(next)}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Members Area — Rotary E-Club of All Star CAMANAVA</title>

  <style>
    /* ========================================
       Base
       ======================================== */

    * {
      box-sizing: border-box;
    }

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

    /* ========================================
       Login Card
       ======================================== */

    .login-card {
      width: 100%;
      max-width: 430px;
      padding: 42px;
      background: white;
      border: 1px solid #cfeaea;
      border-radius: 16px;
      box-shadow: 0 12px 40px rgba(11, 43, 46, 0.10);
    }

    /* ========================================
       Back To Homepage
       ======================================== */

    .home-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: -18px 0 18px -6px;
      padding: 6px;
      border-radius: 6px;
      color: #049393;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
    }

    .home-link:hover,
    .home-link:focus-visible {
      color: #037878;
      text-decoration: underline;
    }

    /* ========================================
       Brand
       ======================================== */

    .brand {
      text-align: center;
      margin-bottom: 30px;
    }

    .brand-mark {
      width: 64px;
      height: 64px;
      margin: 0 auto 18px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #00cccc;
      color: white;
      font-size: 25px;
      font-weight: 700;
    }

    h1 {
      margin: 0 0 8px;
      font-size: 25px;
    }

    .subtitle {
      margin: 0;
      color: #557174;
      line-height: 1.5;
    }

    /* ========================================
       Username & Password Form
       ======================================== */

    label {
      display: block;
      margin: 20px 0 7px;
      font-size: 14px;
      font-weight: 600;
    }

    input {
      width: 100%;
      padding: 13px 14px;
      border: 1px solid #b9dada;
      border-radius: 9px;
      font-size: 16px;
      outline: none;
    }

    input:focus {
      border-color: #00aaaa;
      box-shadow: 0 0 0 3px rgba(0, 204, 204, 0.12);
    }

    .login-button {
      position: relative;
      isolation: isolate;
      width: 100%;
      margin-top: 26px;
      padding: 14px;
      border: 0;
      border-radius: 999px;
      background: radial-gradient(120% 90% at 50% 0%, #4fe3e3 0%, rgba(79,227,227,0) 55%), linear-gradient(180deg, #0fb9b9 0%, #049393 60%, #037a7a 100%);
      box-shadow: inset 0 2px 0 rgba(255,255,255,.55), inset 0 -4px 0 rgba(0,0,0,.16), 0 8px 18px -6px rgba(0,80,80,.35);
      color: white;
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
      transition: transform .15s ease, filter .15s ease, box-shadow .15s ease;
    }

    .login-button::before,
    .google-login::before {
      content: "";
      position: absolute;
      left: 12%;
      right: 12%;
      top: 3px;
      height: 40%;
      border-radius: 999px;
      background: linear-gradient(180deg, rgba(255,255,255,.6), rgba(255,255,255,0));
      pointer-events: none;
      z-index: -1;
    }

    .login-button:hover {
      background: radial-gradient(120% 90% at 50% 0%, #4fe3e3 0%, rgba(79,227,227,0) 55%), linear-gradient(180deg, #11c4c4 0%, #05a0a0 60%, #037a7a 100%);
      transform: translateY(-2px);
      filter: brightness(1.04);
    }

    .login-button:active,
    .google-login:active {
      transform: translateY(2px);
      box-shadow: inset 0 3px 6px rgba(0,0,0,.2), 0 2px 4px rgba(0,80,80,.2);
    }

    .login-button:focus-visible,
    .google-login:focus-visible {
      outline: 3px solid #E8A93B;
      outline-offset: 3px;
    }

    /* ========================================
       Divider
       ======================================== */

    .divider {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 26px 0;
      color: #718486;
      font-size: 13px;
    }

    .divider::before,
    .divider::after {
      content: "";
      flex: 1;
      height: 1px;
      background: #cfeaea;
    }

    /* ========================================
       Google Login
       ======================================== */

    .google-login {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      position: relative;
      isolation: isolate;
      width: 100%;
      padding: 13px 14px;
      border: 0;
      border-radius: 999px;
      background: linear-gradient(180deg, #ffffff 0%, #f1fbfb 60%, #e3f4f4 100%);
      box-shadow: inset 0 2px 0 #fff, inset 0 -3px 0 rgba(4,147,147,.15), 0 0 0 2px #9fdede, 0 6px 14px -6px rgba(0,80,80,.25);
      color: #0b2b2e;
      text-decoration: none;
      font-size: 16px;
      font-weight: 600;
      transition: transform .15s ease, filter .15s ease, box-shadow .15s ease;
    }

    .google-login:hover {
      transform: translateY(-2px);
      filter: brightness(1.04);
      box-shadow: inset 0 2px 0 #fff, inset 0 -3px 0 rgba(4,147,147,.15), 0 0 0 2px #00cccc, 0 8px 16px -6px rgba(0,80,80,.3);
    }

    @media (prefers-reduced-motion: reduce) {
      .login-button, .google-login { transition: none; transform: none !important; }
    }

    .google-icon {
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      color: #4285f4;
    }

    /* ========================================
       Error
       ======================================== */

    .error {
      margin-top: 20px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #fff1f1;
      color: #a12626;
      font-size: 14px;
      line-height: 1.4;
    }

    /* ========================================
       Footer
       ======================================== */

    .footer {
      margin-top: 25px;
      text-align: center;
      color: #718486;
      font-size: 12px;
    }
  </style>
</head>

<body>
  <main class="login-card">

    <a href="/" class="home-link">
      <span aria-hidden="true">←</span>
      Back to homepage
    </a>

    <div class="brand">
      <div class="brand-mark">R</div>

      <h1>Members Area</h1>

      <p class="subtitle">
        Rotary E-Club of All Star CAMANAVA
      </p>
    </div>

    <form method="POST" action="/members/login?next=${encodeURIComponent(next)}">

      <label for="username">Username</label>

      <input
        id="username"
        name="username"
        type="text"
        autocomplete="username"
        required
        autofocus
      >

      <label for="password">Password</label>

      <input
        id="password"
        name="password"
        type="password"
        autocomplete="current-password"
        required
      >

      <button class="login-button" type="submit">
        Log In
      </button>

    </form>

    <div class="divider">
      <span>or</span>
    </div>

    <a
      href="${googleLoginUrl}"
      class="google-login"
    >
      <span class="google-icon">G</span>
      Continue with Google
    </a>

    ${errorHtml}

    <div class="footer">
      Authorized members only.
    </div>

  </main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Cache-Control": "no-store",
    },
  });
}

function getSafeNext(next) {
  if (
    typeof next !== "string" ||
    !next.startsWith("/") ||
    next.startsWith("//")
  ) {
    return "/members/";
  }

  return next;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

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

  return base64UrlEncode(new Uint8Array(signature));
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