/**
 * Cloudflare Worker untuk ROHIS SMAN 4 Purwokerto (Hardened Security v3 — Setara Sistem Keamanan PERPUS)
 * - Kriptografi kata sandi PBKDF2-SHA256 (100.000 putaran) + auto-upgrade mulus dari hash lama + dummy-salt anti-enumerasi waktu respons
 * - Pembatasan percobaan (rate limit) multi-kunci ramah Wi-Fi sekolah: pair(username+IP) maks 5x, username global maks 25x, IP bersama maks 25x (kunci 15 menit)
 * - Cookie sesi bertanda tangan HMAC-SHA256 dengan awalan ketat `__Host-rohis_session` di HTTPS (HttpOnly, Secure, SameSite=Lax, Path=/, tanpa Domain) + pencabutan sesi sisi server
 * - Verifikasi Email Google 2 Langkah (Password + Google OAuth 2.0 / OIDC + PKCE S256 + State + Nonce + Penguncian Subject `sub` permanen)
 * - Proteksi CSRF ketat (`Sec-Fetch-Site` + `Origin`), sanitasi mendalam anti-XSS & anti-prototype-pollution, dan HTTP Security Headers penuh
 */

const ALLOWED_ORIGINS = new Set([
  "https://rohis-sman4pwt.web.id",
  "https://www.rohis-sman4pwt.web.id",
  "https://rohissmapa.farisnasrul542.workers.dev",
  "https://www.rohis-banyumas.web.id",
  "https://rohis-banyumas.web.id",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
]);

const REQUIRED_SCHEMA_VERSION = 3;
const LEGACY_PASSWORD_SALT = "rohis-smapa-2026-salt!";
const DEFAULT_LEGACY_PASSWORD_HASH =
  "6e907e6659dc98beaaa95595eaf36107529f8107fa2d34de7b1b8936c22cac4a";
const DEFAULT_VALID_USERNAMES = ["rohissmapa"];
const DEFAULT_ADMIN_GOOGLE_EMAIL =
  "farisnasrul542@gmail.com, reyhanzahran43@gmail.com";
const DEFAULT_GOOGLE_CLIENT_ID =
  "214156326633-lme808gefn8jaujq0ctbeoj2dq3ikke1.apps.googleusercontent.com";
const DEFAULT_HMAC_KEY =
  "rohis-smapa-edge-hmac-secret-2026-v3-locked#9f8a7c2e";

const PBKDF2_PREFIX = "pbkdf2-sha256$";
const PBKDF2_ITERATIONS = 100000;

const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 menit
const MAX_ACCOUNT_ATTEMPTS = 5; // ketat per pasangan username + IP
const MAX_SHARED_IP_ATTEMPTS = 25; // longgar untuk Wi-Fi sekolah bersama
const MAX_GLOBAL_USERNAME_ATTEMPTS = 25; // cegah DoS penguncian akun dari luar

const SESSION_TTL_DEFAULT_SEC = 8 * 60 * 60; // 8 jam (setara PERPUS 28800s)
const SESSION_TTL_REMEMBER_SEC = 12 * 60 * 60; // 12 jam
const MAX_CONCURRENT_SESSIONS = 5;

const GOOGLE_PW_FLOW_LIFETIME_SEC = 900; // 15 menit
const GOOGLE_CALLBACK_PATH = "/api/google-callback";
const GOOGLE_DENIED_MSG =
  "Email Google ini belum diizinkan. Hubungi admin Rohis SMAPA.";

const MAX_CMS_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_CMS_KEYS = new Set([
  "schemaVersion",
  "rohis_home_cms",
  "rohis_admin_events",
  "rohis_admin_gallery",
  "rohis_admin_aspirasi",
  "rohis_admin_announcement",
  "rohis_admin_pengurus",
  "rohis_admin_divisions",
  "updatedAt",
]);
const CMS_KV_KEY = "cms:sync-v3";
const MAX_RETENTION_YEARS = 5;
const MAX_PENGURUS_PERIODS = 5;
const RETENTION_MS = MAX_RETENTION_YEARS * 365.25 * 24 * 60 * 60 * 1000;
const ID_MONTH_MAP = {
  jan: 0, januari: 0, january: 0,
  feb: 1, februari: 1, february: 1,
  mar: 2, maret: 2, march: 2,
  apr: 3, april: 3,
  mei: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  agu: 7, ags: 7, agustus: 7, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oktober: 9, oct: 9, october: 9,
  nov: 10, november: 10,
  des: 11, desember: 11, dec: 11, december: 11,
};

function parseIndoDateMs(raw) {
  if (!raw || typeof raw !== "string") return 0;
  const s = raw.trim().toLowerCase();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const dmyText = s.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (dmyText && dmyText[2] in ID_MONTH_MAP) {
    return Date.UTC(Number(dmyText[3]), ID_MONTH_MAP[dmyText[2]], Number(dmyText[1]));
  }
  const dmySlash = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  if (dmySlash) return Date.UTC(Number(dmySlash[3]), Number(dmySlash[2]) - 1, Number(dmySlash[1]));
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? 0 : ts;
}

function collectMediaIds(node, out = new Set()) {
  if (!node) return out;
  if (typeof node === "string") {
    const m = node.match(/\/api\/media\/([a-zA-Z0-9._-]{6,80})/);
    if (m) out.add(m[1]);
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectMediaIds(item, out);
    return out;
  }
  if (typeof node === "object") {
    for (const val of Object.values(node)) collectMediaIds(val, out);
  }
  return out;
}

/**
 * Retensi Otomatis 5 Tahun:
 * - Pengurus: simpan maksimal 5 periode terbaru (hapus periode terlama otomatis).
 * - Agenda & Galeri: hapus item bertanggal > 5 tahun lalu (minimal sisakan 3 item terbaru).
 */
function applyFiveYearRetention(state) {
  const now = Date.now();
  const cutoff = now - RETENTION_MS;
  const pruned = { periods: 0, events: 0, gallery: 0, media: 0 };

  if (state.rohis_admin_pengurus && typeof state.rohis_admin_pengurus === "object") {
    const keys = Object.keys(state.rohis_admin_pengurus).sort((a, b) => b.localeCompare(a));
    if (keys.length > MAX_PENGURUS_PERIODS) {
      const keep = new Set(keys.slice(0, MAX_PENGURUS_PERIODS));
      const nextPengurus = {};
      for (const k of keys) {
        if (keep.has(k)) nextPengurus[k] = state.rohis_admin_pengurus[k];
        else pruned.periods += 1;
      }
      state.rohis_admin_pengurus = nextPengurus;
    }
  }

  const pruneDatedArray = (arr, minKeep = 3) => {
    if (!Array.isArray(arr) || arr.length <= minKeep) return { list: arr, removed: 0 };
    const kept = arr.filter((item) => {
      const ts = parseIndoDateMs(item?.date);
      return ts === 0 || ts >= cutoff;
    });
    if (kept.length >= minKeep) {
      return { list: kept, removed: arr.length - kept.length };
    }
    const sorted = [...arr].sort((a, b) => parseIndoDateMs(b?.date) - parseIndoDateMs(a?.date));
    return { list: sorted.slice(0, minKeep), removed: Math.max(0, arr.length - minKeep) };
  };

  if (Array.isArray(state.rohis_admin_events)) {
    const res = pruneDatedArray(state.rohis_admin_events, 3);
    state.rohis_admin_events = res.list;
    pruned.events = res.removed;
  }

  if (Array.isArray(state.rohis_admin_gallery)) {
    const res = pruneDatedArray(state.rohis_admin_gallery, 3);
    state.rohis_admin_gallery = res.list;
    pruned.gallery = res.removed;
  }

  return pruned;
}
const SAFE_DATA_IMAGE_RE =
  /^data:image\/(?:jpeg|jpg|png|webp|gif|avif);base64,[A-Za-z0-9+/=]+(?:#crop=[0-9.,a-z]+)?$/i;

const BLOCKED_PROBE_PATHS = [
  "/.env",
  "/.git",
  "/wp-admin",
  "/wp-login.php",
  "/xmlrpc.php",
  "/phpmyadmin",
  "/.htaccess",
  "/config.php",
  "/phpinfo.php",
  "/.well-known/security.txt",
  "/etc/passwd",
  "/etc/shadow",
  "/proc/self",
  "/windows/win.ini",
];

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SECRET_FIELDS = new Set([
  "password",
  "currentPassword",
  "newPassword",
  "token",
  "credential",
]);
const XSS_PATTERN =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|math|link|meta|style|base|form)\b|<[^>]*\bon[a-z]{2,20}\s*=|(?:href|src|action|formaction)\s*=\s*['"]?\s*(?:javascript|vbscript)\s*:|^\s*(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i;

const SQLI_PAYLOAD_PATTERN =
  /\bunion\s+(?:all\s+)?select\b|;\s*(?:drop|alter|truncate|insert\s+into|delete\s+from|update\s+\w+\s+set)\b|\b(?:information_schema|pg_sleep|waitfor\s+delay|benchmark\s*\(|xp_cmdshell|load_file\s*\()\b|['"`]\s*(?:or|and)\s*['"`]?\d+['"`]?\s*=\s*['"`]?\d+/i;

const PATH_TRAVERSAL_PATTERN =
  /(?:^|[\\/])\.\.(?:[\\/]|$)|%2e%2e|%252e|%00|\0/i;

function hasValidImageMagicBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  // GIF87a / GIF89a: 47 49 46 38
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return true;
  }
  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  // AVIF: .... "ftyp" ("avif" | "avis" | "mif1")
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") return true;
  }
  return false;
}

export const API_SECURITY_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  Expires: "0",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

function cleanEnvValue(raw) {
  const v = String(raw || "").trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    return v.slice(1, -1).trim();
  }
  return v;
}

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

function bytesToBase64Url(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64) {
  const padded =
    b64.replace(/-/g, "+").replace(/_/g, "/") +
    "===".slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBase64Url(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function sha256Bytes(text) {
  const data = new TextEncoder().encode(String(text));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(buf);
}

async function sha256Hex(text) {
  return bytesToHex(await sha256Bytes(text));
}

async function sha256Base64Url(text) {
  return bytesToBase64Url(await sha256Bytes(text));
}

// Perbandingan konstan-waktu berbasis digest SHA-256 (setara equal() di PERPUS)
async function equalConstantTime(a, b) {
  const sa = String(a ?? "");
  const sb = String(b ?? "");
  const ha = await sha256Bytes(sa);
  const hb = await sha256Bytes(sb);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) {
    diff |= ha[i] ^ hb[i];
  }
  return diff === 0 && sa.length === sb.length;
}

// ── PBKDF2-SHA256 PASSWORD HASHING + LEGACY AUTO-UPGRADE ──
async function hashPasswordPbkdf2(
  password,
  salt = crypto.randomUUID(),
  iterations = PBKDF2_ITERATIONS
) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: new TextEncoder().encode(salt),
      iterations,
    },
    keyMaterial,
    256
  );
  return `${PBKDF2_PREFIX}${iterations}$${salt}$${bytesToHex(derived)}`;
}

function parsePbkdf2Hash(stored) {
  if (typeof stored !== "string" || !stored.startsWith(PBKDF2_PREFIX)) {
    return null;
  }
  const parts = stored.split("$");
  if (parts.length !== 4) return null;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const derived = parts[3];
  if (
    !salt ||
    !derived ||
    !Number.isInteger(iterations) ||
    iterations < 10000 ||
    iterations > 1000000
  ) {
    return null;
  }
  return { iterations, salt };
}

async function hashLegacyPassword(plainPassword) {
  return sha256Hex(`${LEGACY_PASSWORD_SALT}:${plainPassword}`);
}

// Selalu menjalankan PBKDF2 (termasuk saat akun tidak cocok) agar waktu respons tidak membocorkan username
async function verifyStoredPassword(password, storedHash) {
  const plain = String(password ?? "");
  if (typeof storedHash === "string" && /^[0-9a-f]{64}$/i.test(storedHash)) {
    // Kompatibilitas hash SHA-256 lama + dummy PBKDF2 agar waktu respons tetap seragam
    await hashPasswordPbkdf2(plain, "dummy-legacy-timing-salt", PBKDF2_ITERATIONS);
    const legacyCandidate = await hashLegacyPassword(plain);
    const ok = await equalConstantTime(
      legacyCandidate.toLowerCase(),
      storedHash.toLowerCase()
    );
    return { ok, needsUpgrade: ok };
  }

  const parsed = parsePbkdf2Hash(storedHash);
  const candidate = await hashPasswordPbkdf2(
    plain,
    parsed ? parsed.salt : "dummy-user-salt",
    parsed ? parsed.iterations : PBKDF2_ITERATIONS
  );
  const ok = Boolean(storedHash && parsed) && (await equalConstantTime(candidate, storedHash));
  return {
    ok,
    needsUpgrade: ok && (parsed?.iterations ?? 0) < PBKDF2_ITERATIONS,
  };
}

// ── EDGE PERSISTENT KV / CACHE STORE ──
const MEM_STORE = (globalThis.__ROHIS_EDGE_STORE_V3__ =
  globalThis.__ROHIS_EDGE_STORE_V3__ || new Map());

async function edgeStoreGet(key, env) {
  if (env && env.AUTH_KV && typeof env.AUTH_KV.get === "function") {
    try {
      const raw = await env.AUTH_KV.get(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        MEM_STORE.set(key, parsed);
        return parsed;
      }
    } catch {}
  }

  if (MEM_STORE.has(key)) {
    return MEM_STORE.get(key);
  }

  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache) {
    try {
      const res = await cache.match(
        new Request(`https://edge-store.rohis-sman4pwt.local/${encodeURIComponent(key)}`, {
          method: "GET",
        })
      );
      if (res) {
        const json = await res.json();
        MEM_STORE.set(key, json);
        return json;
      }
    } catch {}
  }
  return null;
}

async function edgeStorePut(key, value, ttlSeconds, env, ctx) {
  MEM_STORE.set(key, value);
  const serialized = JSON.stringify(value);

  if (env && env.AUTH_KV && typeof env.AUTH_KV.put === "function") {
    try {
      const opts = ttlSeconds ? { expirationTtl: Math.max(60, ttlSeconds) } : undefined;
      const p = env.AUTH_KV.put(key, serialized, opts);
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
      else await p;
    } catch {}
  }

  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache) {
    try {
      const maxAge = ttlSeconds ? Math.max(1, ttlSeconds) : 31536000;
      const res = new Response(serialized, {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${maxAge}`,
        },
      });
      const p = cache.put(
        new Request(`https://edge-store.rohis-sman4pwt.local/${encodeURIComponent(key)}`, {
          method: "GET",
        }),
        res
      );
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
      else await p;
    } catch {}
  }
}

async function edgeStoreDelete(key, env, ctx) {
  MEM_STORE.delete(key);
  if (env && env.AUTH_KV && typeof env.AUTH_KV.delete === "function") {
    try {
      const p = env.AUTH_KV.delete(key);
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
      else await p;
    } catch {}
  }
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache) {
    try {
      const p = cache.delete(
        new Request(`https://edge-store.rohis-sman4pwt.local/${encodeURIComponent(key)}`, {
          method: "GET",
        })
      );
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
      else await p;
    } catch {}
  }
}

// ── COOKIE & ORIGIN HELPERS (SETARA PERPUS) ──
function isHttpsRequest(request) {
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  const fwdProto = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return fwdProto === "https";
}

function sessionCookieName(request) {
  return isHttpsRequest(request) ? "__Host-rohis_session" : "rohis_session";
}

function googlePwCookieName(request) {
  return isHttpsRequest(request) ? "__Host-rohis_google_pw" : "rohis_google_pw";
}

function buildCookie(request, name, value, maxAgeSec, sameSite = "Lax") {
  const secure =
    name.startsWith("__Host-") || isHttpsRequest(request) ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAgeSec}${secure}`;
}

function buildClearSessionCookies(request) {
  const sec = isHttpsRequest(request) ? "; Secure" : "";
  return ["rohis_session", "__Host-rohis_session", "rohis_admin_session"].map(
    (name) =>
      `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${
        name.startsWith("__Host-") ? "; Secure" : sec
      }`
  );
}

function getCookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const parts = raw.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      try {
        return decodeURIComponent(trimmed.slice(name.length + 1));
      } catch {
        return trimmed.slice(name.length + 1);
      }
    }
  }
  return null;
}

function getClientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("X-Forwarded-For") ||
    "local"
  )
    .split(",")[0]
    .trim()
    .slice(0, 64) || "local";
}

function getCorsHeaders(request) {
  const origin = request.headers.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Credentials": "true",
      Vary: "Origin",
    };
  }
  return { Vary: "Origin" };
}

// Proteksi ketat Sec-Fetch-Site + Origin (mencegah CSRF lintas situs pada GET sensitif maupun POST)
function checkSameSiteOrAllowedOrigin(request, { requireOriginOnPost = false } = {}) {
  const fetchSite = (request.headers.get("Sec-Fetch-Site") || "").toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    const origin = request.headers.get("Origin");
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
      return { ok: false, error: "Permintaan lintas situs (cross-site) ditolak." };
    }
  }

  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin) {
    if (origin === url.origin || ALLOWED_ORIGINS.has(origin)) {
      return { ok: true };
    }
    return { ok: false, error: "Origin tidak diizinkan." };
  }

  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin === url.origin || ALLOWED_ORIGINS.has(refOrigin)) {
        return { ok: true };
      }
      return { ok: false, error: "Referer tidak diizinkan." };
    } catch {
      return { ok: false, error: "Referer tidak valid." };
    }
  }

  if (requireOriginOnPost && request.method === "POST") {
    // Izinkan hanya jika bukan dari browser pihak ketiga
    if (fetchSite === "cross-site") {
      return { ok: false, error: "Permintaan lintas situs ditolak." };
    }
  }
  return { ok: true };
}

function applySecurityHeaders(headers, { isHtml = false, isPrivate = false } = {}) {
  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains; preload"
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );
  headers.set("Cross-Origin-Opener-Policy", "same-origin");

  if (isHtml) {
    headers.set(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://accounts.google.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://rohissmapa.farisnasrul542.workers.dev https://rohis-sman4pwt.web.id https://www.rohis-banyumas.web.id https://rohis-banyumas.web.id https://freeimage.host https://iili.io",
        "frame-src https://accounts.google.com",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self' https://accounts.google.com",
      ].join("; ")
    );
  }

  if (isPrivate) {
    for (const [k, v] of Object.entries(API_SECURITY_HEADERS)) {
      headers.set(k, v);
    }
  } else if (isHtml) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Robots-Tag", "index, follow");
    headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  } else {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
}

function jsonResponse(data, status, request, extraHeaders = {}, cookies = []) {
  const headers = new Headers({
    ...API_SECURITY_HEADERS,
    ...getCorsHeaders(request),
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  applySecurityHeaders(headers, { isPrivate: true });
  for (const c of cookies) {
    headers.append("Set-Cookie", c);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

// ── MULTI-KEY ATOMIC RATE LIMITING (SETARA PERPUS) ──
async function checkRateLimits(keys, limitFor, env, customMessage) {
  const now = Date.now();
  for (const key of keys) {
    const rec = await edgeStoreGet(`rl:${key}`, env);
    if (rec && Number(rec.until) >= now && Number(rec.count) >= limitFor(key)) {
      const waitMin = Math.max(1, Math.ceil((Number(rec.until) - now) / 60000));
      return {
        blocked: true,
        message:
          customMessage ||
          `Terlalu banyak percobaan gagal (maksimal 5x). Akses dikunci otomatis selama ${waitMin} menit.`,
      };
    }
  }
  return { blocked: false };
}

async function reserveRateLimitAttempts(keys, limitFor, env, ctx, customMessage) {
  const now = Date.now();
  const updated = [];

  for (const key of keys) {
    const prev = await edgeStoreGet(`rl:${key}`, env);
    const expired = !prev || Number(prev.until) < now;
    const next = {
      count: expired ? 1 : Number(prev.count || 0) + 1,
      until: expired ? now + LOCKOUT_DURATION_MS : Number(prev.until),
    };
    await edgeStorePut(`rl:${key}`, next, 900, env, ctx);
    updated.push({ key, next });
  }

  const over = updated
    .filter(({ key, next }) => next.until >= now && next.count > limitFor(key))
    .map(({ key }) => key);

  if (over.length > 0) {
    // Rollback penghitung kunci lain yang belum lewat batas agar penyerang tidak ikut mengunci IP bersama / akun asli
    for (const { key, next } of updated) {
      if (!over.includes(key)) {
        await edgeStorePut(
          `rl:${key}`,
          { count: Math.max(0, next.count - 1), until: next.until },
          900,
          env,
          ctx
        );
      }
    }
    return {
      blocked: true,
      message:
        customMessage ||
        "Terlalu banyak percobaan gagal (maksimal 5x). Akses dikunci otomatis selama 15 menit.",
    };
  }
  return { blocked: false };
}

async function releaseSingleAttempt(key, env, ctx) {
  const prev = await edgeStoreGet(`rl:${key}`, env);
  if (!prev) return;
  const nextCount = Math.max(0, Number(prev.count || 0) - 1);
  if (nextCount === 0) {
    await edgeStoreDelete(`rl:${key}`, env, ctx);
  } else {
    await edgeStorePut(`rl:${key}`, { count: nextCount, until: prev.until }, 900, env, ctx);
  }
}

async function clearRateLimitKeys(keys, env, ctx) {
  for (const key of keys) {
    await edgeStoreDelete(`rl:${key}`, env, ctx);
  }
}

async function recordFailedKeys(keys, env, ctx) {
  const now = Date.now();
  for (const key of keys) {
    const prev = await edgeStoreGet(`rl:${key}`, env);
    const expired = !prev || Number(prev.until) < now;
    const next = {
      count: expired ? 1 : Number(prev.count || 0) + 1,
      until: expired ? now + LOCKOUT_DURATION_MS : Number(prev.until),
    };
    await edgeStorePut(`rl:${key}`, next, 900, env, ctx);
  }
}

// ── GOOGLE OAUTH2 / OIDC CONFIG & VERIFICATION (SETARA PERPUS) ──
function parseAllowedGoogleEmails(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function mergeAllowedGoogleEmails(...sources) {
  const merged = [];
  const seen = new Set();
  for (const src of sources) {
    for (const email of parseAllowedGoogleEmails(src)) {
      if (!seen.has(email)) {
        seen.add(email);
        merged.push(email);
      }
    }
  }
  return merged.join(", ");
}

function validateGoogleEmailsInput(rawInput, workspaceDomain = "") {
  const raw = String(rawInput ?? "").trim().toLowerCase();
  if (!raw) return { ok: true, value: "" };
  const list = parseAllowedGoogleEmails(raw);
  if (list.length === 0 || list.length > 5) {
    return { ok: false, error: "Maksimal 5 email Google per akun." };
  }
  for (const email of list) {
    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)
    ) {
      return { ok: false, error: `Format email Google tidak valid: ${email}` };
    }
    if (workspaceDomain && email.split("@").at(-1) !== workspaceDomain) {
      return {
        ok: false,
        error: `Gunakan email Google Workspace resmi (@${workspaceDomain}).`,
      };
    }
  }
  return { ok: true, value: Array.from(new Set(list)).join(", ") };
}

function getGoogleConfig(env, creds) {
  const rawClientId = cleanEnvValue(env?.GOOGLE_CLIENT_ID);
  const clientSecret = cleanEnvValue(env?.GOOGLE_CLIENT_SECRET).replace(
    /^GOOGLE_CLIENT_SECRET\s*=\s*/i,
    ""
  );
  const hasSecret = Boolean(clientSecret);
  const explicitVerify = cleanEnvValue(env?.GOOGLE_VERIFY_PASSWORD).toLowerCase();
  const explicitDisabled = explicitVerify === "false";
  const allowedEmails = parseAllowedGoogleEmails(
    creds?.googleEmail || cleanEnvValue(env?.ADMIN_GOOGLE_EMAIL) || DEFAULT_ADMIN_GOOGLE_EMAIL
  );
  const requirePasswordVerification =
    !explicitDisabled &&
    (explicitVerify === "true" ||
      Boolean(creds?.requireGoogleVerification && hasSecret) ||
      (hasSecret && allowedEmails.length > 0));
  const clientId =
    rawClientId || (hasSecret || explicitVerify === "true" ? DEFAULT_GOOGLE_CLIENT_ID : "");
  const domain = cleanEnvValue(env?.GOOGLE_WORKSPACE_DOMAIN).toLowerCase();

  return {
    clientId,
    clientSecret,
    hasSecret,
    domain,
    allowedEmails,
    requirePasswordVerification,
  };
}

function resolveGoogleRedirectUri(request, env) {
  const explicit = cleanEnvValue(env?.GOOGLE_REDIRECT_URI);
  if (explicit) return explicit;
  const reqUrl = new URL(request.url);
  const proto = isHttpsRequest(request) ? "https" : "http";
  const fwdHost = (request.headers.get("x-forwarded-host") || "")
    .split(",")[0]
    .trim();
  const safeFwd = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(fwdHost) ? fwdHost : "";
  const host =
    safeFwd && ALLOWED_ORIGINS.has(`${proto}://${safeFwd}`)
      ? safeFwd
      : reqUrl.host;
  return `${proto}://${host}${GOOGLE_CALLBACK_PATH}`;
}

// Pengikatan permanen email -> Google `sub` (mencegah pengambilalihan jika email didaur ulang)
function resolveGoogleSubjectBinding(
  userId,
  email,
  allowedEmails,
  currentSubject,
  payloadSub
) {
  let subjectMap = {};
  if (currentSubject && String(currentSubject).startsWith("{")) {
    try {
      const parsed = JSON.parse(currentSubject);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string") subjectMap[k] = v;
        }
      }
    } catch {
      subjectMap = {};
    }
  } else if (currentSubject && allowedEmails.length === 1) {
    if (currentSubject !== payloadSub) return { ok: false };
  }
  if (subjectMap[email] && subjectMap[email] !== payloadSub) {
    return { ok: false };
  }
  subjectMap._uid = userId;
  subjectMap[email] = payloadSub;
  return { ok: true, nextSubject: JSON.stringify(subjectMap) };
}

let cachedJwks = { keys: null, fetchedAt: 0 };

async function getGoogleJwks() {
  if (typeof globalThis.__ROHIS_TEST_GOOGLE_JWKS__ === "function") {
    return globalThis.__ROHIS_TEST_GOOGLE_JWKS__();
  }
  const now = Date.now();
  if (cachedJwks.keys && now - cachedJwks.fetchedAt < 3600 * 1000) {
    return cachedJwks.keys;
  }
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!res.ok) {
    throw new Error("Gagal memuat kunci publik verifikasi Google.");
  }
  const data = await res.json();
  if (!Array.isArray(data?.keys)) {
    throw new Error("Format JWKS Google tidak valid.");
  }
  cachedJwks = { keys: data.keys, fetchedAt: now };
  return data.keys;
}

async function verifyGoogleIdToken(idToken, expectedNonce, expectedClientId, workspaceDomain) {
  if (typeof idToken !== "string" || idToken.length > 8192) {
    throw new Error("Verifikasi Google gagal atau sudah kedaluwarsa.");
  }
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Format token Google tidak valid.");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Algoritma token Google tidak didukung.");
  }

  const keys = await getGoogleJwks();
  const jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk) {
    throw new Error("Kunci tanda tangan Google tidak ditemukan.");
  }

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const signedBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const sigBytes = base64UrlToBytes(sigB64);
  const sigValid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    sigBytes,
    signedBytes
  );
  if (!sigValid) {
    throw new Error("Tanda tangan token Google tidak sah.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const validIssuer =
    payload.iss === "https://accounts.google.com" ||
    payload.iss === "accounts.google.com";
  const audMatch = Array.isArray(payload.aud)
    ? payload.aud.includes(expectedClientId)
    : payload.aud === expectedClientId;

  if (
    !validIssuer ||
    !audMatch ||
    Number(payload.exp || 0) <= nowSec ||
    payload.nonce !== expectedNonce
  ) {
    throw new Error("Verifikasi Google gagal atau sudah kedaluwarsa.");
  }

  const email = String(payload.email || "").trim().toLowerCase();
  if (
    !payload.email_verified ||
    !email ||
    !payload.sub ||
    (workspaceDomain && payload.hd !== workspaceDomain)
  ) {
    throw new Error(GOOGLE_DENIED_MSG);
  }

  if (!email.endsWith("@gmail.com") && !payload.hd) {
    throw new Error(
      "Gunakan akun Gmail (@gmail.com) atau akun Google Workspace sekolah yang resmi."
    );
  }

  return { email, payload };
}

// ── CREDENTIALS & SERVER-SIDE SESSION STORE ──
const CREDS_KEY = "auth:admin-creds-v3";
const SESSIONS_KEY = "auth:admin-sessions-v3";

async function loadStoredCredentials(env) {
  const existing = await edgeStoreGet(CREDS_KEY, env);
  if (existing && existing.passwordHash) {
    return {
      username: existing.username || "rohissmapa",
      passwordHash: existing.passwordHash,
      credVersion: Number(existing.credVersion || 1),
      googleEmail: mergeAllowedGoogleEmails(
        typeof existing.googleEmail === "string" ? existing.googleEmail : "",
        cleanEnvValue(env?.ADMIN_GOOGLE_EMAIL) || DEFAULT_ADMIN_GOOGLE_EMAIL
      ),
      googleSubject: existing.googleSubject || null,
      requireGoogleVerification:
        typeof existing.requireGoogleVerification === "boolean"
          ? existing.requireGoogleVerification
          : true,
    };
  }

  // Migrasi otomatis dari cache v1 jika pernah diubah sebelumnya
  const legacyCache = typeof caches !== "undefined" ? caches.default : null;
  if (legacyCache) {
    try {
      const res = await legacyCache.match(
        new Request("https://auth-store.rohis-sman4pwt.local/admin-creds-v1", {
          method: "GET",
        })
      );
      if (res) {
        const legacy = await res.json();
        if (legacy && legacy.passwordHash) {
          return {
            username: legacy.username || "rohissmapa",
            passwordHash: legacy.passwordHash,
            credVersion: Number(legacy.credVersion || 1),
            googleEmail:
              cleanEnvValue(env?.ADMIN_GOOGLE_EMAIL) || DEFAULT_ADMIN_GOOGLE_EMAIL,
            googleSubject: null,
            requireGoogleVerification: true,
          };
        }
      }
    } catch {}
  }

  if (env && env.ADMIN_PASSWORD) {
    return {
      username: String(env.ADMIN_USERNAME || "rohissmapa").toLowerCase(),
      passwordHash: await hashPasswordPbkdf2(String(env.ADMIN_PASSWORD)),
      credVersion: 1,
      googleEmail:
        cleanEnvValue(env?.ADMIN_GOOGLE_EMAIL) || DEFAULT_ADMIN_GOOGLE_EMAIL,
      googleSubject: null,
      requireGoogleVerification: true,
    };
  }

  return {
    username: "rohissmapa",
    passwordHash: DEFAULT_LEGACY_PASSWORD_HASH,
    credVersion: 1,
    googleEmail:
      cleanEnvValue(env?.ADMIN_GOOGLE_EMAIL) || DEFAULT_ADMIN_GOOGLE_EMAIL,
    googleSubject: null,
    requireGoogleVerification: true,
  };
}

async function saveStoredCredentials(creds, env, ctx) {
  await edgeStorePut(CREDS_KEY, creds, 31536000, env, ctx);
}

async function getHmacKey(env) {
  const secret = cleanEnvValue(env?.SESSION_SECRET) || DEFAULT_HMAC_KEY;
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function createSignedSession(
  { username, credVersion, googleVerified, rememberMe },
  env,
  ctx
) {
  const ttlSec = rememberMe ? SESSION_TTL_REMEMBER_SEC : SESSION_TTL_DEFAULT_SEC;
  const now = Date.now();
  const exp = now + ttlSec * 1000;
  const rawId = randomBase64Url(32);
  const payload = {
    sid: rawId,
    sub: String(username).toLowerCase(),
    role: "superadmin",
    iat: now,
    exp,
    credVersion: Number(credVersion || 1),
    gv: Boolean(googleVerified),
  };

  const payloadB64 = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const key = await getHmacKey(env);
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payloadB64)
  );
  const token = `${payloadB64}.${bytesToBase64Url(sigBuf)}`;
  const tokenHash = await sha256Hex(token);

  const rawList = (await edgeStoreGet(SESSIONS_KEY, env)) || [];
  const activeList = Array.isArray(rawList)
    ? rawList.filter((s) => s && Number(s.exp) > now)
    : [];
  activeList.push({
    tokenHash,
    sub: payload.sub,
    exp,
    credVersion: payload.credVersion,
    gv: payload.gv,
  });
  const trimmed = activeList.slice(-MAX_CONCURRENT_SESSIONS);
  await edgeStorePut(SESSIONS_KEY, trimmed, SESSION_TTL_REMEMBER_SEC, env, ctx);

  return { token, expiresAt: exp, maxAgeSec: ttlSec };
}

async function revokeAllSessions(env, ctx) {
  await edgeStorePut(SESSIONS_KEY, [], SESSION_TTL_REMEMBER_SEC, env, ctx);
}

async function revokeSingleSession(token, env, ctx) {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  const rawList = (await edgeStoreGet(SESSIONS_KEY, env)) || [];
  if (!Array.isArray(rawList)) return;
  const filtered = rawList.filter((s) => s && s.tokenHash !== tokenHash);
  await edgeStorePut(SESSIONS_KEY, filtered, SESSION_TTL_REMEMBER_SEC, env, ctx);
}

function extractSessionToken(request) {
  const fromHostCookie = getCookieValue(request, "__Host-rohis_session");
  if (fromHostCookie) return fromHostCookie;
  const fromPlainCookie = getCookieValue(request, "rohis_session");
  if (fromPlainCookie) return fromPlainCookie;
  const fromLegacyCookie = getCookieValue(request, "rohis_admin_session");
  if (fromLegacyCookie) return fromLegacyCookie;

  const authHeader = request.headers.get("Authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  return null;
}

async function verifySessionRequest(request, env) {
  const token = extractSessionToken(request);
  if (!token || typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const key = await getHmacKey(env);
    const expectedSig = bytesToBase64Url(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64))
    );
    if (!(await equalConstantTime(sigB64, expectedSig))) {
      return null;
    }

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payloadB64))
    );
    const now = Date.now();
    if (!payload || !payload.exp || now > Number(payload.exp)) return null;

    const creds = await loadStoredCredentials(env);
    if (Number(payload.credVersion || 1) !== Number(creds.credVersion || 1)) {
      return null;
    }

    const google = getGoogleConfig(env, creds);
    // Jika mode verifikasi 2 langkah Google aktif, sesi tanpa verifikasi Google langsung ditolak!
    if (google.requirePasswordVerification && !payload.gv) {
      return null;
    }

    const rawList = await edgeStoreGet(SESSIONS_KEY, env);
    if (Array.isArray(rawList)) {
      const tokenHash = await sha256Hex(token);
      const found = rawList.find(
        (s) => s && s.tokenHash === tokenHash && Number(s.exp) > now
      );
      if (!found) return null;
    }

    return { payload, creds, token };
  } catch {
    return null;
  }
}

// ── DEEP PAYLOAD SANITIZATION (SETARA PERPUS) ──
function sanitizePayload(input, depth = 0, fieldKey = "") {
  if (depth > 12) {
    throw new Error("Struktur data terlalu dalam.");
  }
  if (input === null || input === undefined) return input;

  if (typeof input === "string") {
    if (depth === 1 && SECRET_FIELDS.has(fieldKey)) return input;
    const cleaned = input.replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,
      ""
    );
    if (SAFE_DATA_IMAGE_RE.test(cleaned)) {
      if (cleaned.length > 600000) {
        throw new Error("Ukuran gambar data terlalu besar (maksimal 600KB).");
      }
      return cleaned;
    }
    if (cleaned.length > 20000) {
      throw new Error("Teks melebihi batas panjang karakter yang diizinkan.");
    }
    if (XSS_PATTERN.test(cleaned)) {
      throw new Error(
        "Input mengandung skrip atau atribut HTML berbahaya yang ditolak sistem."
      );
    }
    if (SQLI_PAYLOAD_PATTERN.test(cleaned)) {
      throw new Error(
        "Input mengandung pola injeksi SQL berbahaya yang ditolak sistem."
      );
    }
    return cleaned;
  }

  if (typeof input === "number" || typeof input === "boolean") return input;

  if (Array.isArray(input)) {
    if (input.length > 500) {
      throw new Error("Jumlah elemen daftar melebihi batas aman.");
    }
    return input.map((item) => sanitizePayload(item, depth + 1, fieldKey));
  }

  if (typeof input === "object") {
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) {
      throw new Error("Objek payload tidak valid.");
    }
    const entries = Object.entries(input);
    if (entries.length > 200) {
      throw new Error("Jumlah properti objek melebihi batas aman.");
    }
    const clean = {};
    for (const [k, v] of entries) {
      if (DANGEROUS_KEYS.has(k) || k.startsWith("$")) {
        throw new Error(
          "Properti berbahaya (__proto__/constructor/prototype/$operator) ditolak."
        );
      }
      clean[k] = sanitizePayload(v, depth + 1, k);
    }
    return clean;
  }

  return undefined;
}

// ── 2-STEP GOOGLE OAUTH2 + PKCE S256 FLOW ──
async function beginGooglePasswordVerification(
  request,
  creds,
  rememberMe,
  pairKey,
  userKey,
  env,
  ctx
) {
  const google = getGoogleConfig(env, creds);
  if (!google.clientId || !google.clientSecret) {
    return jsonResponse(
      {
        ok: false,
        error:
          "Verifikasi Email Google belum siap di server (GOOGLE_CLIENT_SECRET belum diisi).",
      },
      400,
      request
    );
  }
  if (google.allowedEmails.length === 0) {
    return jsonResponse(
      {
        ok: false,
        error:
          "Email Google untuk akun admin ini belum didaftarkan. Hubungi Super Admin.",
      },
      400,
      request
    );
  }

  const redirectUri = resolveGoogleRedirectUri(request, env);
  const verifier = randomBase64Url(32); // 43 karakter base64url (standar PKCE RFC 7636)
  const state = await sha256Hex(`state:${verifier}`);
  const nonce = await sha256Hex(`nonce:${verifier}`);
  const codeChallenge = await sha256Base64Url(verifier);
  const now = Date.now();

  await edgeStorePut(
    `gflow:${state}`,
    {
      state,
      username: creds.username,
      credVersion: creds.credVersion || 1,
      passwordHash: creds.passwordHash,
      googleEmail: creds.googleEmail,
      redirectUri,
      rememberMe: Boolean(rememberMe),
      expires: now + GOOGLE_PW_FLOW_LIFETIME_SEC * 1000,
    },
    GOOGLE_PW_FLOW_LIFETIME_SEC,
    env,
    ctx
  );

  await clearRateLimitKeys([pairKey, userKey], env, ctx);

  const authParams = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    prompt: "select_account",
    hl: "id",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  if (google.allowedEmails.length === 1) {
    authParams.set("login_hint", google.allowedEmails[0]);
  }

  const googleUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;
  const pwCookie = buildCookie(
    request,
    googlePwCookieName(request),
    verifier,
    GOOGLE_PW_FLOW_LIFETIME_SEC,
    "Lax"
  );

  return jsonResponse(
    { ok: true, requiresGoogleVerification: true, googleUrl },
    200,
    request,
    {},
    [pwCookie]
  );
}

async function handleGooglePasswordCallback(request, env, ctx) {
  const reqUrl = new URL(request.url);
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  applySecurityHeaders(headers, { isPrivate: true });

  const finish = (destination) => {
    headers.set("Location", destination);
    headers.append(
      "Set-Cookie",
      buildCookie(request, googlePwCookieName(request), "", 0, "Lax")
    );
    return new Response(null, { status: 303, headers });
  };

  const cbKey = `gcb:${getClientIp(request)}`;
  const cbLimit = await checkRateLimits([cbKey], () => 30, env);
  if (cbLimit.blocked) {
    return finish("/admin?google=rate_limited");
  }

  const verifier = getCookieValue(request, googlePwCookieName(request));
  if (!verifier || !/^[\w-]{43}$/.test(verifier)) {
    return finish("/admin?google=expired");
  }

  const state = await sha256Hex(`state:${verifier}`);
  if (reqUrl.searchParams.get("state") !== state) {
    return finish("/admin?google=expired");
  }

  const flow = await edgeStoreGet(`gflow:${state}`, env);
  // Konsumsi sekali pakai (mencegah replay callback paralel)
  await edgeStoreDelete(`gflow:${state}`, env, ctx);

  const expectedRedirectUri = resolveGoogleRedirectUri(request, env);
  if (
    !flow ||
    Number(flow.expires || 0) <= Date.now() ||
    flow.redirectUri !== expectedRedirectUri
  ) {
    return finish("/admin?google=expired");
  }

  if (reqUrl.searchParams.has("error")) {
    return finish("/admin?google=cancelled");
  }

  const creds = await loadStoredCredentials(env);
  const google = getGoogleConfig(env, creds);
  if (
    !google.requirePasswordVerification ||
    Number(creds.credVersion || 1) !== Number(flow.credVersion || 1) ||
    creds.passwordHash !== flow.passwordHash
  ) {
    return finish("/admin?google=expired");
  }

  const code = reqUrl.searchParams.get("code");
  if (!code || code.length > 4096) {
    await recordFailedKeys([cbKey], env, ctx);
    return finish("/admin?google=failed");
  }

  let idToken = null;
  try {
    if (typeof globalThis.__ROHIS_TEST_GOOGLE_TOKEN_EXCHANGE__ === "function") {
      const t = await globalThis.__ROHIS_TEST_GOOGLE_TOKEN_EXCHANGE__({
        code,
        codeVerifier: verifier,
        redirectUri: expectedRedirectUri,
      });
      idToken = t?.id_token;
    } else {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          redirect_uri: expectedRedirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }).toString(),
      });
      if (!tokenRes.ok) {
        await recordFailedKeys([cbKey], env, ctx);
        return finish("/admin?google=token_exchange");
      }
      const tokenJson = await tokenRes.json();
      idToken = tokenJson?.id_token;
    }
  } catch {
    await recordFailedKeys([cbKey], env, ctx);
    return finish("/admin?google=token_exchange");
  }

  if (!idToken) {
    await recordFailedKeys([cbKey], env, ctx);
    return finish("/admin?google=token_exchange");
  }

  let verified;
  try {
    const expectedNonce = await sha256Hex(`nonce:${verifier}`);
    verified = await verifyGoogleIdToken(
      idToken,
      expectedNonce,
      google.clientId,
      google.domain
    );
  } catch (err) {
    const msg = String(err?.message || "");
    await recordFailedKeys([cbKey], env, ctx);
    if (msg === GOOGLE_DENIED_MSG) return finish("/admin?google=mismatch");
    if (msg.includes("Gmail")) return finish("/admin?google=unverified_domain");
    return finish("/admin?google=failed");
  }

  const allowedEmails = parseAllowedGoogleEmails(creds.googleEmail);
  if (!allowedEmails.includes(verified.email)) {
    await recordFailedKeys([cbKey], env, ctx);
    return finish("/admin?google=mismatch");
  }

  const subjectBinding = resolveGoogleSubjectBinding(
    "owner",
    verified.email,
    allowedEmails,
    creds.googleSubject,
    verified.payload.sub
  );
  if (!subjectBinding.ok) {
    await recordFailedKeys([cbKey], env, ctx);
    return finish("/admin?google=failed");
  }

  if (creds.googleSubject !== subjectBinding.nextSubject) {
    await saveStoredCredentials(
      { ...creds, googleSubject: subjectBinding.nextSubject },
      env,
      ctx
    );
  }

  try {
    const session = await createSignedSession(
      {
        username: creds.username,
        credVersion: creds.credVersion || 1,
        googleVerified: true,
        rememberMe: Boolean(flow.rememberMe),
      },
      env,
      ctx
    );
    headers.append(
      "Set-Cookie",
      buildCookie(
        request,
        sessionCookieName(request),
        session.token,
        session.maxAgeSec,
        "Lax"
      )
    );
    return finish("/admin");
  } catch {
    return finish("/admin?google=session_error");
  }
}

// ── MAIN CLOUDFLARE WORKER ENTRYPOINT ──
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();
    const pathnameLower = url.pathname.toLowerCase();

    // 0. Blokir scanner / probing path berbahaya, Path Traversal, & injeksi SQL di URL sejak awal
    let decodedSearch = "";
    try {
      decodedSearch = decodeURIComponent(url.search || "");
    } catch {
      const headers = new Headers({ "Content-Type": "text/plain" });
      applySecurityHeaders(headers, { isPrivate: true });
      return new Response("Bad Request", { status: 400, headers });
    }

    if (
      PATH_TRAVERSAL_PATTERN.test(request.url) ||
      PATH_TRAVERSAL_PATTERN.test(url.pathname) ||
      PATH_TRAVERSAL_PATTERN.test(url.search) ||
      SQLI_PAYLOAD_PATTERN.test(decodedSearch) ||
      BLOCKED_PROBE_PATHS.some(
        (p) => pathnameLower === p || pathnameLower.startsWith(`${p}/`)
      )
    ) {
      const headers = new Headers({ "Content-Type": "text/plain" });
      applySecurityHeaders(headers, { isPrivate: true });
      return new Response("Forbidden", { status: 403, headers });
    }

    // 1. Handle CORS Preflight dengan origin allowlist ketat
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      const headers = new Headers(getCorsHeaders(request));
      applySecurityHeaders(headers, { isPrivate: true });
      return new Response(null, { status: 204, headers });
    }

    // 1.2. Callback Verifikasi Google 2 Langkah (/api/google-callback)
    if (url.pathname === GOOGLE_CALLBACK_PATH && request.method === "GET") {
      return handleGooglePasswordCallback(request, env, ctx);
    }

    // 1.5. Endpoint Otentikasi Server-Side (/api/auth/*)
    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      const originCheck = checkSameSiteOrAllowedOrigin(request, {
        requireOriginOnPost: true,
      });
      if (!originCheck.ok) {
        return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
      }

      let body;
      try {
        body = sanitizePayload(await request.json());
      } catch (err) {
        return jsonResponse(
          { ok: false, error: err?.message || "Format permintaan login tidak valid." },
          400,
          request
        );
      }

      const rawUser = String(body?.username || "").trim().toLowerCase();
      const rawPassword = String(body?.password || "");
      const rememberMe = Boolean(body?.rememberMe);

      if (
        !rawUser ||
        !/^[a-z0-9._-]{3,40}$/.test(rawUser) ||
        !rawPassword ||
        rawPassword.length > 128
      ) {
        return jsonResponse(
          { ok: false, error: "Nama pengguna atau kata sandi tidak sesuai." },
          400,
          request
        );
      }

      const ip = getClientIp(request);
      const keys = [`ip:${ip}`, `pair:${rawUser}|${ip}`, `username:${rawUser}`];
      const limitFor = (k) =>
        k.startsWith("pair:")
          ? MAX_ACCOUNT_ATTEMPTS
          : k.startsWith("username:")
          ? MAX_GLOBAL_USERNAME_ATTEMPTS
          : MAX_SHARED_IP_ATTEMPTS;

      const preCheck = await checkRateLimits(keys, limitFor, env);
      if (preCheck.blocked) {
        return jsonResponse(
          { ok: false, rateLimited: true, error: preCheck.message },
          429,
          request
        );
      }

      const reserved = await reserveRateLimitAttempts(keys, limitFor, env, ctx);
      if (reserved.blocked) {
        return jsonResponse(
          { ok: false, rateLimited: true, error: reserved.message },
          429,
          request
        );
      }

      const creds = await loadStoredCredentials(env);
      const expectedUser = String(creds.username || "rohissmapa").toLowerCase();
      const userMatches =
        (await equalConstantTime(rawUser, expectedUser)) ||
        (!creds.username && DEFAULT_VALID_USERNAMES.includes(rawUser));

      const pwResult = await verifyStoredPassword(
        rawPassword,
        userMatches ? creds.passwordHash : null
      );

      if (!userMatches || !pwResult.ok) {
        const pairRec = await edgeStoreGet(`rl:${keys[1]}`, env);
        const remaining = Math.max(
          0,
          MAX_ACCOUNT_ATTEMPTS - Number(pairRec?.count || 1)
        );
        return jsonResponse(
          {
            ok: false,
            error:
              remaining > 0
                ? `Nama pengguna atau kata sandi tidak sesuai. Sisa percobaan: ${remaining}x.`
                : "Terlalu banyak percobaan gagal. Akses dikunci otomatis 15 menit.",
          },
          401,
          request
        );
      }

      // Auto-upgrade hash lama ke PBKDF2-SHA256 secara transparan
      let activeCreds = creds;
      if (pwResult.needsUpgrade) {
        try {
          const upgradedHash = await hashPasswordPbkdf2(rawPassword);
          activeCreds = { ...creds, passwordHash: upgradedHash };
          await saveStoredCredentials(activeCreds, env, ctx);
        } catch {}
      }

      // Login berhasil tidak menghabiskan jatah IP bersama sekolah
      await releaseSingleAttempt(keys[0], env, ctx);

      const google = getGoogleConfig(env, activeCreds);
      if (google.requirePasswordVerification) {
        return beginGooglePasswordVerification(
          request,
          activeCreds,
          rememberMe,
          keys[1],
          keys[2],
          env,
          ctx
        );
      }

      await clearRateLimitKeys([keys[1], keys[2]], env, ctx);

      const session = await createSignedSession(
        {
          username: activeCreds.username,
          credVersion: activeCreds.credVersion || 1,
          googleVerified: false,
          rememberMe,
        },
        env,
        ctx
      );

      const cookieStr = buildCookie(
        request,
        sessionCookieName(request),
        session.token,
        session.maxAgeSec,
        "Lax"
      );

      return jsonResponse(
        {
          ok: true,
          syncToken: session.token,
          expiresAt: session.expiresAt,
          username: activeCreds.username,
        },
        200,
        request,
        {},
        [cookieStr]
      );
    }

    // Status sesi & konfigurasi verifikasi email (tanpa membocorkan mode backend/rahasia)
    if (
      (url.pathname === "/api/auth/verify" ||
        url.pathname === "/api/auth/session") &&
      request.method === "GET"
    ) {
      const originCheck = checkSameSiteOrAllowedOrigin(request);
      if (!originCheck.ok) {
        return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
      }

      const creds = await loadStoredCredentials(env);
      const google = getGoogleConfig(env, creds);
      const verified = await verifySessionRequest(request, env);

      if (!verified) {
        return jsonResponse(
          {
            ok: false,
            authenticated: false,
            googleVerificationRequired: google.requirePasswordVerification,
            googleConfigured: Boolean(google.clientId && google.hasSecret),
          },
          url.pathname === "/api/auth/session" ? 200 : 401,
          request
        );
      }

      return jsonResponse(
        {
          ok: true,
          authenticated: true,
          syncToken: verified.token,
          username: creds.username || verified.payload.sub,
          googleEmail: creds.googleEmail || "",
          requireGoogleVerification: Boolean(creds.requireGoogleVerification),
          googleVerificationRequired: google.requirePasswordVerification,
          googleConfigured: Boolean(google.clientId && google.hasSecret),
          expiresAt: verified.payload.exp,
        },
        200,
        request
      );
    }

    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      const originCheck = checkSameSiteOrAllowedOrigin(request, {
        requireOriginOnPost: true,
      });
      if (!originCheck.ok) {
        return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
      }

      const token = extractSessionToken(request);
      await revokeSingleSession(token, env, ctx);
      return jsonResponse(
        { ok: true },
        200,
        request,
        {},
        buildClearSessionCookies(request)
      );
    }

    if (url.pathname === "/api/auth/change-credentials" && request.method === "POST") {
      const originCheck = checkSameSiteOrAllowedOrigin(request, {
        requireOriginOnPost: true,
      });
      if (!originCheck.ok) {
        return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
      }

      const verifiedSession = await verifySessionRequest(request, env);
      if (!verifiedSession) {
        return jsonResponse(
          { ok: false, error: "Sesi tidak valid. Silakan masuk kembali." },
          401,
          request
        );
      }

      let body;
      try {
        body = sanitizePayload(await request.json());
      } catch (err) {
        return jsonResponse(
          { ok: false, error: err?.message || "Input tidak valid." },
          400,
          request
        );
      }

      const currentPassword = String(body?.currentPassword || "");
      const newPassword = String(body?.newPassword || "").trim();
      const rawNewUsername = String(body?.newUsername || "")
        .trim()
        .toLowerCase();

      if (!currentPassword || currentPassword.length > 128) {
        return jsonResponse(
          { ok: false, error: "Masukkan kata sandi saat ini untuk verifikasi." },
          400,
          request
        );
      }

      const ip = getClientIp(request);
      const credKeys = [`ip:${ip}`, `cred:${verifiedSession.creds.username}|${ip}`];
      const credLimit = (k) =>
        k.startsWith("ip:") ? MAX_SHARED_IP_ATTEMPTS : MAX_ACCOUNT_ATTEMPTS;

      const preLimit = await checkRateLimits(credKeys, credLimit, env);
      if (preLimit.blocked) {
        return jsonResponse(
          { ok: false, rateLimited: true, error: preLimit.message },
          429,
          request
        );
      }

      const reserved = await reserveRateLimitAttempts(credKeys, credLimit, env, ctx);
      if (reserved.blocked) {
        return jsonResponse(
          { ok: false, rateLimited: true, error: reserved.message },
          429,
          request
        );
      }

      const creds = verifiedSession.creds;
      const pwCheck = await verifyStoredPassword(currentPassword, creds.passwordHash);
      if (!pwCheck.ok) {
        return jsonResponse(
          { ok: false, error: "Kata sandi saat ini tidak sesuai." },
          401,
          request
        );
      }

      const nextUser = rawNewUsername || creds.username || "rohissmapa";
      if (!/^[a-zA-Z0-9._-]{3,40}$/.test(nextUser)) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Nama pengguna harus 3–40 huruf, angka, titik, garis bawah, atau tanda hubung.",
          },
          400,
          request
        );
      }

      let nextHash = pwCheck.needsUpgrade
        ? await hashPasswordPbkdf2(currentPassword)
        : creds.passwordHash;

      if (newPassword) {
        if (newPassword.length < 12 || newPassword.length > 128) {
          return jsonResponse(
            { ok: false, error: "Kata sandi baru harus 12–128 karakter." },
            400,
            request
          );
        }
        if (newPassword === currentPassword) {
          return jsonResponse(
            {
              ok: false,
              error: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
            },
            400,
            request
          );
        }
        nextHash = await hashPasswordPbkdf2(newPassword);
      }

      const workspaceDomain = cleanEnvValue(
        env?.GOOGLE_WORKSPACE_DOMAIN
      ).toLowerCase();
      let nextGoogleEmail = creds.googleEmail || "";
      let nextGoogleSubject = creds.googleSubject || null;

      if (body?.googleEmail !== undefined) {
        const emailCheck = validateGoogleEmailsInput(
          body.googleEmail,
          workspaceDomain
        );
        if (!emailCheck.ok) {
          return jsonResponse({ ok: false, error: emailCheck.error }, 400, request);
        }
        if (emailCheck.value !== creds.googleEmail) {
          nextGoogleSubject = null; // Reset subject binding saat daftar email berubah
        }
        nextGoogleEmail = emailCheck.value;
      }

      const nextRequireGoogle =
        typeof body?.requireGoogleVerification === "boolean"
          ? body.requireGoogleVerification
          : creds.requireGoogleVerification;

      const googleAfter = getGoogleConfig(env, {
        ...creds,
        googleEmail: nextGoogleEmail,
        requireGoogleVerification: nextRequireGoogle,
      });

      if (googleAfter.requirePasswordVerification && !nextGoogleEmail) {
        return jsonResponse(
          {
            ok: false,
            error:
              "Isi minimal 1 Email Google terlebih dahulu sebelum mengaktifkan verifikasi 2 langkah.",
          },
          400,
          request
        );
      }

      const nextCreds = {
        username: nextUser,
        passwordHash: nextHash,
        credVersion: Number(creds.credVersion || 1) + 1,
        googleEmail: nextGoogleEmail,
        googleSubject: nextGoogleSubject,
        requireGoogleVerification: nextRequireGoogle,
        updatedAt: Date.now(),
      };

      await saveStoredCredentials(nextCreds, env, ctx);
      await releaseSingleAttempt(credKeys[0], env, ctx);
      await clearRateLimitKeys([credKeys[1]], env, ctx);
      // Cabut seluruh sesi perangkat lain secara instan (setara PERPUS)
      await revokeAllSessions(env, ctx);

      const freshSession = await createSignedSession(
        {
          username: nextUser,
          credVersion: nextCreds.credVersion,
          googleVerified: Boolean(
            verifiedSession.payload.gv || googleAfter.requirePasswordVerification
          ),
          rememberMe: true,
        },
        env,
        ctx
      );

      const cookieStr = buildCookie(
        request,
        sessionCookieName(request),
        freshSession.token,
        freshSession.maxAgeSec,
        "Lax"
      );

      return jsonResponse(
        {
          ok: true,
          syncToken: freshSession.token,
          username: nextUser,
          googleEmail: nextGoogleEmail,
          requireGoogleVerification: nextRequireGoogle,
          googleVerificationRequired: googleAfter.requirePasswordVerification,
          expiresAt: freshSession.expiresAt,
          message:
            "Kredensial berhasil diperbarui. Seluruh sesi perangkat lain telah diakhiri.",
        },
        200,
        request,
        {},
        [cookieStr]
      );
    }

    // 2. Endpoint Sinkronisasi Data Lintas Domain (/api/cms-sync)
    if (url.pathname === "/api/cms-sync") {
      const cache = typeof caches !== "undefined" ? caches.default : null;
      const cacheKey = new Request(
        "https://sync-cache.rohis-sman4pwt.local/cms-sync-v3",
        { method: "GET" }
      );

      if (request.method === "GET") {
        const publicSyncHeaders = { "Cross-Origin-Resource-Policy": "cross-origin" };
        // 1) Prioritas utama: Cloudflare Workers KV (persisten global lintas perangkat)
        try {
          const kvData = await edgeStoreGet(CMS_KV_KEY, env);
          if (
            kvData &&
            typeof kvData === "object" &&
            !kvData.empty &&
            Number(kvData.schemaVersion) >= REQUIRED_SCHEMA_VERSION
          ) {
            globalThis.__ROHIS_SHARED_STATE_V3__ = {
              ...globalThis.__ROHIS_SHARED_STATE_V3__,
              ...kvData,
            };
            return jsonResponse(
              globalThis.__ROHIS_SHARED_STATE_V3__,
              200,
              request,
              publicSyncHeaders
            );
          }
        } catch {}

        if (cache) {
          try {
            const cachedRes = await cache.match(cacheKey);
            if (cachedRes) {
              const cachedJson = await cachedRes.json();
              if (
                cachedJson &&
                typeof cachedJson === "object" &&
                !cachedJson.empty &&
                Number(cachedJson.schemaVersion) >= REQUIRED_SCHEMA_VERSION
              ) {
                globalThis.__ROHIS_SHARED_STATE_V3__ = {
                  ...globalThis.__ROHIS_SHARED_STATE_V3__,
                  ...cachedJson,
                };
                return jsonResponse(
                  globalThis.__ROHIS_SHARED_STATE_V3__,
                  200,
                  request,
                  publicSyncHeaders
                );
              }
            }
          } catch {}
        }

        if (
          globalThis.__ROHIS_SHARED_STATE_V3__ &&
          Number(globalThis.__ROHIS_SHARED_STATE_V3__.schemaVersion) >=
            REQUIRED_SCHEMA_VERSION
        ) {
          return jsonResponse(
            globalThis.__ROHIS_SHARED_STATE_V3__,
            200,
            request,
            publicSyncHeaders
          );
        }

        return jsonResponse(
          { empty: true, schemaVersion: REQUIRED_SCHEMA_VERSION },
          200,
          request,
          publicSyncHeaders
        );
      }

      if (request.method === "POST") {
        const originCheck = checkSameSiteOrAllowedOrigin(request, {
          requireOriginOnPost: true,
        });
        if (!originCheck.ok) {
          return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
        }

        const verified = await verifySessionRequest(request, env);
        if (!verified) {
          return jsonResponse(
            {
              ok: false,
              error:
                "Unauthorized: Silakan masuk sebagai Admin terlebih dahulu.",
            },
            401,
            request
          );
        }

        try {
          const contentLength = Number(
            request.headers.get("Content-Length") || "0"
          );
          if (contentLength > MAX_CMS_BODY_BYTES) {
            return jsonResponse(
              { ok: false, error: "Payload terlalu besar." },
              413,
              request
            );
          }

          const rawText = await request.text();
          if (rawText.length > MAX_CMS_BODY_BYTES) {
            return jsonResponse(
              { ok: false, error: "Payload melebihi batas maksimum." },
              413,
              request
            );
          }

          const incomingRaw = JSON.parse(rawText);
          if (
            !incomingRaw ||
            Number(incomingRaw.schemaVersion) < REQUIRED_SCHEMA_VERSION
          ) {
            return jsonResponse(
              { ok: false, ignored: true, reason: "Outdated schema version" },
              200,
              request
            );
          }

          const filteredIncoming = {};
          for (const key of Object.keys(incomingRaw)) {
            if (ALLOWED_CMS_KEYS.has(key)) {
              filteredIncoming[key] = sanitizePayload(incomingRaw[key], 1, key);
            }
          }

          let existing = (await edgeStoreGet(CMS_KV_KEY, env)) || globalThis.__ROHIS_SHARED_STATE_V3__ || {};
          if (cache && Object.keys(existing).length === 0) {
            try {
              const cachedRes = await cache.match(cacheKey);
              if (cachedRes) {
                const cachedJson = await cachedRes.json();
                if (
                  cachedJson &&
                  typeof cachedJson === "object" &&
                  Number(cachedJson.schemaVersion) >= REQUIRED_SCHEMA_VERSION
                ) {
                  existing = { ...existing, ...cachedJson };
                }
              }
            } catch {}
          }

          const prevMediaIds = collectMediaIds(existing);
          const merged = {
            ...existing,
            ...filteredIncoming,
            schemaVersion: REQUIRED_SCHEMA_VERSION,
            updatedAt: Date.now(),
          };
          const pruned = applyFiveYearRetention(merged);

          // Bersihkan otomatis foto di KV yang sudah terhapus (manual atau kena retensi 5 tahun)
          const activeMediaIds = collectMediaIds(merged);
          for (const oldId of prevMediaIds) {
            if (!activeMediaIds.has(oldId)) {
              pruned.media += 1;
              await edgeStoreDelete(`media:${oldId}`, env, ctx);
              if (cache) {
                try {
                  const delP = cache.delete(
                    new Request(
                      `https://media-cache.rohis-sman4pwt.local/media/${encodeURIComponent(oldId)}`,
                      { method: "GET" }
                    )
                  );
                  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(delP);
                } catch {}
              }
            }
          }

          globalThis.__ROHIS_SHARED_STATE_V3__ = merged;
          // Simpan permanen tanpa kedaluwarsa (ttl = 0) ke Cloudflare Workers KV
          await edgeStorePut(CMS_KV_KEY, merged, 0, env, ctx);

          if (cache) {
            try {
              const cacheRes = new Response(JSON.stringify(merged), {
                headers: {
                  "Content-Type": "application/json",
                  "Cache-Control": "public, max-age=31536000",
                },
              });
              const cachePut = cache.put(cacheKey, cacheRes);
              if (ctx && typeof ctx.waitUntil === "function") {
                ctx.waitUntil(cachePut);
              } else {
                await cachePut;
              }
            } catch {}
          }

          return jsonResponse(
            { ok: true, updatedAt: merged.updatedAt, pruned },
            200,
            request
          );
        } catch (err) {
          return jsonResponse(
            { ok: false, error: err?.message || String(err) },
            400,
            request
          );
        }
      }

      return jsonResponse({ ok: false, error: "Method Not Allowed" }, 405, request);
    }

    // 2.4. Endpoint Penyajian Media Permanen (/api/media/<id>)
    if (
      url.pathname.startsWith("/api/media/") &&
      (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS")
    ) {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Max-Age": "86400",
          },
        });
      }
      const mediaId = url.pathname.slice("/api/media/".length).trim();
      if (!/^[a-zA-Z0-9._-]{6,80}$/.test(mediaId)) {
        return new Response("Not Found", { status: 404 });
      }

      const mediaCache = typeof caches !== "undefined" ? caches.default : null;
      const mediaCacheReq = new Request(
        `https://media-cache.rohis-sman4pwt.local/media/${encodeURIComponent(mediaId)}`,
        { method: "GET" }
      );
      if (mediaCache && request.method === "GET") {
        try {
          const cachedMedia = await mediaCache.match(mediaCacheReq);
          if (cachedMedia) return cachedMedia;
        } catch {}
      }

      const record = await edgeStoreGet(`media:${mediaId}`, env);
      if (!record || typeof record.base64 !== "string") {
        return new Response("Not Found", { status: 404 });
      }
      try {
        const binary = atob(record.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const mediaHeaders = {
          "Content-Type": record.mime || "image/jpeg",
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "public, max-age=31536000, immutable",
          "Cross-Origin-Resource-Policy": "cross-origin",
          "Access-Control-Allow-Origin": "*",
          "X-Content-Type-Options": "nosniff",
        };
        if (request.method === "HEAD") {
          return new Response(null, { status: 200, headers: mediaHeaders });
        }
        const fullRes = new Response(bytes, { status: 200, headers: mediaHeaders });
        if (mediaCache) {
          try {
            const p = mediaCache.put(mediaCacheReq, fullRes.clone());
            if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
          } catch {}
        }
        return fullRes;
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    }

    // 2.5. Endpoint Upload Gambar Permanen (/api/upload-image) — Wajib Sesi Admin Terverifikasi
    if (url.pathname === "/api/upload-image") {
      if (request.method === "POST") {
        const originCheck = checkSameSiteOrAllowedOrigin(request, {
          requireOriginOnPost: true,
        });
        if (!originCheck.ok) {
          return jsonResponse({ ok: false, error: originCheck.error }, 403, request);
        }

        const verified = await verifySessionRequest(request, env);
        if (!verified) {
          return jsonResponse(
            {
              ok: false,
              error: "Unauthorized: Login admin diperlukan untuk mengunggah.",
            },
            401,
            request
          );
        }

        const ip = getClientIp(request);
        const upKey = `upload:${ip}`;
        const upLimit = await checkRateLimits(
          [upKey],
          () => 150,
          env,
          "Batas unggah foto tercapai (maksimal 150 foto per 15 menit). Coba lagi sebentar lagi."
        );
        if (upLimit.blocked) {
          return jsonResponse({ ok: false, error: upLimit.message }, 429, request);
        }
        await recordFailedKeys([upKey], env, ctx);

        try {
          const formData = await request.formData();
          const file =
            formData.get("file") ||
            formData.get("image") ||
            formData.get("source");
          if (!file || typeof file === "string") {
            return jsonResponse(
              { ok: false, error: "File gambar tidak valid." },
              400,
              request
            );
          }

          if (file.size > MAX_UPLOAD_BYTES) {
            return jsonResponse(
              { ok: false, error: "Ukuran file melebihi batas 5MB." },
              413,
              request
            );
          }

          const allowedMimes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
            "image/avif",
          ];
          if (file.type && !allowedMimes.includes(file.type.toLowerCase())) {
            return jsonResponse(
              {
                ok: false,
                error: "Format file tidak diizinkan. Gunakan JPG/PNG/WEBP.",
              },
              415,
              request
            );
          }

          // Verifikasi Magic Bytes biner asli (mencegah file HTML/PHP/SVG/JS palsu berekstensi .jpg)
          const headBuf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
          if (!hasValidImageMagicBytes(headBuf)) {
            return jsonResponse(
              {
                ok: false,
                error:
                  "Isi biner file bukan gambar asli (JPG/PNG/WEBP/GIF/AVIF). Unggahan ditolak.",
              },
              415,
              request
            );
          }

          // Prioritas 1: Simpan permanen tanpa kedaluwarsa (ttl = 0) di Cloudflare Workers KV
          if (env && env.AUTH_KV && typeof env.AUTH_KV.put === "function") {
            try {
              const arrBuf = await file.arrayBuffer();
              const bytes = new Uint8Array(arrBuf);
              let binary = "";
              const chunkSize = 0x8000;
              for (let i = 0; i < bytes.length; i += chunkSize) {
                binary += String.fromCharCode.apply(
                  null,
                  bytes.subarray(i, i + chunkSize)
                );
              }
              const base64 = btoa(binary);
              const mime = (file.type || "image/jpeg").toLowerCase();
              const ext =
                mime === "image/png"
                  ? "png"
                  : mime === "image/webp"
                  ? "webp"
                  : mime === "image/gif"
                  ? "gif"
                  : mime === "image/avif"
                  ? "avif"
                  : "jpg";
              const mediaId = `${Date.now().toString(36)}-${crypto
                .randomUUID()
                .slice(0, 8)}.${ext}`;
              await edgeStorePut(
                `media:${mediaId}`,
                { mime, base64, createdAt: Date.now() },
                0,
                env,
                ctx
              );
              const originHost =
                url.hostname === "localhost" || url.hostname === "127.0.0.1"
                  ? url.origin
                  : "https://rohissmapa.farisnasrul542.workers.dev";
              const publicMediaUrl = `${originHost}/api/media/${mediaId}`;
              return jsonResponse({ ok: true, url: publicMediaUrl }, 200, request);
            } catch {}
          }

          const uploadForm = new FormData();
          uploadForm.append(
            "key",
            cleanEnvValue(env?.FREEIMAGE_API_KEY) ||
              "6d207e02198a847aa98d0a2a901485a5"
          );
          uploadForm.append("action", "upload");
          uploadForm.append("format", "json");
          uploadForm.append("source", file, file.name || "upload.jpg");

          const upstream = await fetch("https://freeimage.host/api/1/upload", {
            method: "POST",
            body: uploadForm,
          });

          if (!upstream.ok) {
            return jsonResponse(
              { ok: false, error: "Gagal mengunggah gambar ke layanan CDN." },
              502,
              request
            );
          }

          const j = await upstream.json();
          const imgUrl = j?.image?.url || j?.image?.display_url;
          if (!imgUrl) {
            return jsonResponse(
              { ok: false, error: "Gagal mendapatkan URL gambar CDN." },
              500,
              request
            );
          }

          return jsonResponse({ ok: true, url: imgUrl }, 200, request);
        } catch (err) {
          return jsonResponse(
            { ok: false, error: err?.message || "Gagal memproses unggahan." },
            500,
            request
          );
        }
      }

      return jsonResponse({ ok: false, error: "Method Not Allowed" }, 405, request);
    }

    // 3. Pemisahan Domain Otomatis
    if (
      hostname.includes("workers.dev") &&
      (url.pathname === "/" ||
        url.pathname === "" ||
        url.pathname === "/index.html")
    ) {
      return Response.redirect(`${url.origin}/admin`, 302);
    }

    const isPublicDomain =
      hostname.includes("rohis-sman4pwt.web.id") ||
      hostname.includes("rohis-banyumas.web.id");

    if (
      isPublicDomain &&
      (pathnameLower === "/admin" ||
        pathnameLower.startsWith("/admin/") ||
        pathnameLower === "/login")
    ) {
      return Response.redirect(`${url.origin}/`, 302);
    }

    // 4. Layani aset statis Next.js dari ./out dengan HTTP Security Headers penuh
    const assetRes = await env.ASSETS.fetch(request);
    const contentType = assetRes.headers.get("content-type") || "";
    const isHtml =
      contentType.includes("text/html") ||
      url.pathname === "/" ||
      url.pathname === "" ||
      url.pathname.endsWith(".html");

    const isAdminRoute =
      pathnameLower === "/admin" ||
      pathnameLower.startsWith("/admin/") ||
      pathnameLower === "/login";

    const isWorkersDev = hostname.includes("workers.dev");

    const newHeaders = new Headers(assetRes.headers);
    applySecurityHeaders(newHeaders, {
      isHtml,
      isPrivate: isAdminRoute || isWorkersDev,
    });

    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers: newHeaders,
    });
  },
};
