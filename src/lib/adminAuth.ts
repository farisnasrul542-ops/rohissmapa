/**
 * Sistem Otentikasi & Verifikasi Email Google 2 Langkah Panel Admin ROHIS SMAPA (Hardened v3 — Setara PERPUS)
 * - Kredensial sesi utama disimpan pada cookie HttpOnly `__Host-rohis_session` (tidak menyimpan token sesi di localStorage)
 * - Mendukung Verifikasi Email Google 2 Langkah (Password -> Pilih Akun Google resmi OAuth2/OIDC + PKCE S256)
 * - Tetap mendukung mode dev lokal (`next dev` di localhost) secara aman saat Worker tidak aktif
 */

const AUTH_STATE_CACHE_KEY = "rohis_admin_auth_meta_v3";
const CUSTOM_PASSWORD_HASH_KEY = "rohis_admin_custom_pw_hash_v2";
const CUSTOM_USERNAME_KEY = "rohis_admin_custom_username_v1";
const CUSTOM_GOOGLE_EMAIL_KEY = "rohis_admin_google_email_v1";

export const DEFAULT_ADMIN_USERNAME = "rohissmapa";
export const DEFAULT_ADMIN_GOOGLE_EMAIL =
  "farisnasrul542@gmail.com, reyhanzahran43@gmail.com";

const PASSWORD_SALT = "rohis-smapa-2026-salt!";
const DEFAULT_PASSWORD_HASH =
  "6e907e6659dc98beaaa95595eaf36107529f8107fa2d34de7b1b8936c22cac4a";
const VALID_FALLBACK_USERNAMES = ["rohissmapa"];

// Token sinkronisasi lintas domain hanya disimpan di memori JS (tidak pernah di localStorage)
let inMemorySyncToken: string | null = null;

export const GOOGLE_CALLBACK_MESSAGES: Record<string, string> = {
  cancelled: "Verifikasi Google dibatalkan. Silakan masuk kembali.",
  mismatch:
    "Akun Google yang dipilih berbeda dari email yang terdaftar untuk akun admin ini.",
  expired: "Waktu verifikasi Google sudah habis. Silakan masuk kembali.",
  rate_limited:
    "Terlalu banyak percobaan verifikasi Google. Tunggu sekitar 15 menit lalu coba lagi.",
  token_exchange:
    "Gagal menukar kode login dengan Google. Pastikan GOOGLE_CLIENT_SECRET dan Redirect URI (/api/google-callback) di Google Cloud Console & Cloudflare sudah sesuai.",
  unverified_domain:
    "Gunakan akun Gmail (@gmail.com) atau akun Google Workspace sekolah yang sudah terverifikasi.",
  session_error:
    "Verifikasi Google berhasil, tetapi gagal menyimpan sesi masuk ke server. Silakan masuk ulang sekali lagi.",
  failed:
    "Verifikasi Google gagal (identitas token tidak cocok atau kedaluwarsa). Silakan masuk kembali.",
};

export interface AdminSessionStatus {
  authenticated: boolean;
  username: string;
  googleEmail: string;
  requireGoogleVerification: boolean;
  googleVerificationRequired: boolean;
  googleConfigured: boolean;
  expiresAt?: number;
}

function isLocalhostEnv(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")
  );
}

async function computeSaltedSha256(plain: string): Promise<string> {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    return "";
  }
  const bytes = new TextEncoder().encode(`${PASSWORD_SALT}:${plain}`);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function getStoredAdminUsername(): string {
  if (typeof window === "undefined") return DEFAULT_ADMIN_USERNAME;
  try {
    const custom = localStorage.getItem(CUSTOM_USERNAME_KEY);
    return custom && custom.trim().length > 0
      ? custom.trim()
      : DEFAULT_ADMIN_USERNAME;
  } catch {
    return DEFAULT_ADMIN_USERNAME;
  }
}

export function getStoredAdminGoogleEmail(): string {
  if (typeof window === "undefined") return DEFAULT_ADMIN_GOOGLE_EMAIL;
  try {
    const saved = localStorage.getItem(CUSTOM_GOOGLE_EMAIL_KEY);
    return saved !== null ? saved : DEFAULT_ADMIN_GOOGLE_EMAIL;
  } catch {
    return DEFAULT_ADMIN_GOOGLE_EMAIL;
  }
}

export function getAdminSessionToken(): string | null {
  return inMemorySyncToken;
}

export function isAdminAuthenticated(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = sessionStorage.getItem(AUTH_STATE_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.authenticated || !parsed.expiresAt) return false;
    if (Date.now() > Number(parsed.expiresAt)) {
      clearClientAuthMeta();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function saveClientAuthMeta(meta: {
  username: string;
  googleEmail?: string;
  expiresAt: number;
  syncToken?: string | null;
}): void {
  if (typeof window === "undefined") return;
  if (meta.syncToken) {
    inMemorySyncToken = meta.syncToken;
  }
  try {
    // Hanya menyimpan status boolean & waktu kedaluwarsa di sessionStorage tab (tanpa token rahasia!)
    sessionStorage.setItem(
      AUTH_STATE_CACHE_KEY,
      JSON.stringify({
        authenticated: true,
        username: meta.username,
        expiresAt: meta.expiresAt,
      })
    );
    if (meta.username) {
      localStorage.setItem(CUSTOM_USERNAME_KEY, meta.username);
    }
    if (typeof meta.googleEmail === "string") {
      localStorage.setItem(CUSTOM_GOOGLE_EMAIL_KEY, meta.googleEmail);
    }
    // Bersihkan sisa kunci sesi lama yang mungkin pernah tersimpan di localStorage versi terdahulu
    localStorage.removeItem("rohis_admin_auth_session_v1");
    sessionStorage.removeItem("rohis_admin_auth_session_v1");
    window.dispatchEvent(new Event("rohis_admin_auth_changed"));
  } catch {}
}

function clearClientAuthMeta(): void {
  inMemorySyncToken = null;
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(AUTH_STATE_CACHE_KEY);
    localStorage.removeItem("rohis_admin_auth_session_v1");
    sessionStorage.removeItem("rohis_admin_auth_session_v1");
    window.dispatchEvent(new Event("rohis_admin_auth_changed"));
  } catch {}
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  message?: string;
  rateLimited?: boolean;
  requiresGoogleVerification?: boolean;
  googleUrl?: string;
}

export async function fetchSessionStatus(): Promise<AdminSessionStatus> {
  const fallback: AdminSessionStatus = {
    authenticated: false,
    username: getStoredAdminUsername(),
    googleEmail: getStoredAdminGoogleEmail(),
    requireGoogleVerification: true,
    googleVerificationRequired: false,
    googleConfigured: false,
  };

  if (typeof window === "undefined") return fallback;

  try {
    const res = await fetch("/api/auth/session", {
      method: "GET",
      credentials: "include",
    });

    if (res.status === 404) {
      // Mode next dev lokal tanpa Cloudflare Worker
      if (isLocalhostEnv()) {
        const localAuth = isAdminAuthenticated();
        return {
          ...fallback,
          authenticated: localAuth,
        };
      }
      return fallback;
    }

    if (!res.ok) {
      clearClientAuthMeta();
      return fallback;
    }

    const json = await res.json().catch(() => null);
    if (!json?.authenticated) {
      clearClientAuthMeta();
      return {
        ...fallback,
        googleVerificationRequired: Boolean(json?.googleVerificationRequired),
        googleConfigured: Boolean(json?.googleConfigured),
      };
    }

    const expiresAt =
      Number(json.expiresAt) || Date.now() + 8 * 60 * 60 * 1000;
    const username = json.username || getStoredAdminUsername();
    const googleEmail =
      typeof json.googleEmail === "string"
        ? json.googleEmail
        : getStoredAdminGoogleEmail();

    saveClientAuthMeta({
      username,
      googleEmail,
      expiresAt,
      syncToken: json.syncToken || null,
    });

    return {
      authenticated: true,
      username,
      googleEmail,
      requireGoogleVerification: json.requireGoogleVerification !== false,
      googleVerificationRequired: Boolean(json.googleVerificationRequired),
      googleConfigured: Boolean(json.googleConfigured),
      expiresAt,
    };
  } catch {
    if (isLocalhostEnv()) {
      return {
        ...fallback,
        authenticated: isAdminAuthenticated(),
      };
    }
    return fallback;
  }
}

export async function verifySessionWithServer(): Promise<boolean> {
  const status = await fetchSessionStatus();
  return status.authenticated;
}

export async function loginWithServerAuth(
  username: string,
  password: string,
  rememberMe = true
): Promise<AuthResult> {
  const cleanUser = username.trim().toLowerCase() || DEFAULT_ADMIN_USERNAME;

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username: cleanUser, password, rememberMe }),
    });

    if (res.status !== 404 && res.status !== 405) {
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        if (json.googleUrl) {
          return {
            ok: true,
            requiresGoogleVerification: true,
            googleUrl: String(json.googleUrl),
          };
        }
        const expiresAt =
          Number(json.expiresAt) ||
          Date.now() + (rememberMe ? 12 : 8) * 60 * 60 * 1000;
        saveClientAuthMeta({
          username: json.username || cleanUser,
          expiresAt,
          syncToken: json.syncToken || null,
        });
        return { ok: true };
      }
      return {
        ok: false,
        rateLimited: Boolean(json?.rateLimited || res.status === 429),
        error:
          json?.error || "Nama pengguna atau kata sandi tidak sesuai.",
      };
    }
  } catch {
    if (!isLocalhostEnv()) {
      return {
        ok: false,
        error:
          "Tidak dapat terhubung ke server otentikasi. Periksa koneksi internet Anda.",
      };
    }
  }

  // Fallback KHUSUS environment localhost dev (`next dev` tanpa worker.mjs)
  if (isLocalhostEnv()) {
    const validLocal = await verifyLocalHashedPassword(password, cleanUser);
    if (validLocal) {
      saveClientAuthMeta({
        username: cleanUser,
        expiresAt:
          Date.now() + (rememberMe ? 12 : 8) * 60 * 60 * 1000,
        syncToken: "local-dev-session",
      });
      return { ok: true };
    }
    return {
      ok: false,
      error: "Nama pengguna atau kata sandi tidak sesuai.",
    };
  }

  return {
    ok: false,
    error: "Server otentikasi tidak tersedia.",
  };
}

async function verifyLocalHashedPassword(
  inputPassword: string,
  inputUsername?: string
): Promise<boolean> {
  if (!inputPassword) return false;
  const candidateHash = await computeSaltedSha256(inputPassword);
  let expectedHash = DEFAULT_PASSWORD_HASH;
  try {
    const customHash = localStorage.getItem(CUSTOM_PASSWORD_HASH_KEY);
    if (customHash && /^[0-9a-f]{64}$/i.test(customHash)) {
      expectedHash = customHash;
    }
  } catch {}

  if (candidateHash !== expectedHash) return false;

  if (inputUsername && inputUsername.trim() !== "") {
    const clean = inputUsername.trim().toLowerCase();
    const expectedUser = getStoredAdminUsername().toLowerCase();
    return clean === expectedUser || VALID_FALLBACK_USERNAMES.includes(clean);
  }
  return true;
}

export async function changeAdminCredentialsWithServer(
  currentPassword: string,
  newPassword: string,
  newUsername: string,
  googleEmail?: string,
  requireGoogleVerification?: boolean
): Promise<AuthResult> {
  const cleanNewUser =
    newUsername.trim().toLowerCase() || getStoredAdminUsername();

  if (newPassword && (newPassword.length < 12 || newPassword.length > 128)) {
    return {
      ok: false,
      error: "Kata sandi baru harus 12–128 karakter.",
    };
  }
  if (newPassword && newPassword === currentPassword) {
    return {
      ok: false,
      error: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    };
  }

  try {
    const res = await fetch("/api/auth/change-credentials", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(inMemorySyncToken
          ? { Authorization: `Bearer ${inMemorySyncToken}` }
          : {}),
      },
      credentials: "include",
      body: JSON.stringify({
        currentPassword,
        newPassword: newPassword.trim(),
        newUsername: cleanNewUser,
        ...(googleEmail !== undefined ? { googleEmail: googleEmail.trim() } : {}),
        ...(typeof requireGoogleVerification === "boolean"
          ? { requireGoogleVerification }
          : {}),
      }),
    });

    if (res.status !== 404 && res.status !== 405) {
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        saveClientAuthMeta({
          username: json.username || cleanNewUser,
          googleEmail:
            typeof json.googleEmail === "string" ? json.googleEmail : googleEmail,
          expiresAt:
            Number(json.expiresAt) || Date.now() + 12 * 60 * 60 * 1000,
          syncToken: json.syncToken || inMemorySyncToken,
        });
        return {
          ok: true,
          message:
            json.message ||
            "Kredensial berhasil diperbarui. Seluruh sesi perangkat lain telah diakhiri.",
        };
      }
      return {
        ok: false,
        rateLimited: Boolean(json?.rateLimited || res.status === 429),
        error: json?.error || "Kata sandi saat ini tidak sesuai!",
      };
    }
  } catch {
    if (!isLocalhostEnv()) {
      return {
        ok: false,
        error: "Gagal menghubungi server untuk memperbarui kredensial.",
      };
    }
  }

  // Fallback dev lokal
  if (isLocalhostEnv()) {
    const valid = await verifyLocalHashedPassword(currentPassword);
    if (!valid) {
      return { ok: false, error: "Kata sandi saat ini tidak sesuai!" };
    }
    try {
      localStorage.setItem(CUSTOM_USERNAME_KEY, cleanNewUser);
      if (googleEmail !== undefined) {
        localStorage.setItem(CUSTOM_GOOGLE_EMAIL_KEY, googleEmail.trim());
      }
      if (newPassword.trim()) {
        const nextHash = await computeSaltedSha256(newPassword.trim());
        if (nextHash) {
          localStorage.setItem(CUSTOM_PASSWORD_HASH_KEY, nextHash);
        }
      }
      window.dispatchEvent(new Event("rohis_admin_auth_changed"));
      return { ok: true, message: "Pengaturan akun berhasil disimpan (mode lokal)." };
    } catch {
      return { ok: false, error: "Gagal menyimpan kredensial lokal." };
    }
  }

  return { ok: false, error: "Server tidak tersedia." };
}

export function logoutAdmin(): void {
  if (typeof window === "undefined") return;
  const currentToken = inMemorySyncToken;
  clearClientAuthMeta();
  fetch("/api/auth/logout", {
    method: "POST",
    headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : {},
    credentials: "include",
  }).catch(() => {});
}
