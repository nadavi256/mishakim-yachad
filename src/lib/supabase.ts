import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? "";

/** True only when both public env vars are set. Local dev without them stays on mock data. */
export function isSupabaseConfigured(): boolean {
  return url.startsWith("https://") && anonKey.length > 20;
}

export function isGoogleEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_GOOGLE === "true";
}

/** 6-digit code entry. Off until a custom SMTP template can include {{ .Token }}. */
export function isEmailOtpCodeEnabled(): boolean {
  return import.meta.env.VITE_EMAIL_OTP_CODE === "true";
}

/**
 * Email magic links use the implicit grant so the link carries the session in the
 * hash and works in a different browser than the one that requested it.
 * The app client stays on PKCE for a later Google sign-in in the same browser.
 */
function emailLinkClient(): SupabaseClient | null {
  if (!isSupabaseConfigured() || typeof window === "undefined") return null;
  return createClient(url, anonKey, {
    auth: {
      flowType: "implicit",
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: false,
    },
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(url, anonKey, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/** Site root without a hash, so the magic-link code is not eaten by the router. */
export function authRedirectUrl(): string {
  const origin = typeof window === "undefined" ? "https://nadavi256.github.io" : window.location.origin;
  return `${origin}${import.meta.env.BASE_URL}`;
}

/** Turn a magic-link hash (`#access_token=`) into a session before HashRouter mounts. */
export async function consumeAuthCallback(): Promise<void> {
  if (!supabase || typeof window === "undefined") return;
  const hash = window.location.hash;
  if (hash.includes("access_token=")) {
    const params = new URLSearchParams(hash.slice(hash.indexOf("access_token=")));
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");
    if (access_token && refresh_token) {
      await supabase.auth.setSession({ access_token, refresh_token });
    }
  }
  await supabase.auth.getSession();
  const base = import.meta.env.BASE_URL || "/";
  if (window.location.search.includes("code=") || hash.includes("access_token=") || hash.includes("error=")) {
    window.history.replaceState(null, "", `${base}#/`);
  }
}

export function hebrewAuthError(message: string, status?: number): string {
  const text = message.toLowerCase();
  if (
    status === 429
    || text.includes("rate limit")
    || text.includes("too many")
    || text.includes("only request this")
    || text.includes("email rate")
    || text.includes("over_email_send_rate_limit")
  ) {
    return "אפשר לשלוח רק שני מיילים בשעה בתוכנית החינמית. נסו שוב מאוחר יותר.";
  }
  return message;
}

export async function sendEmailCode(email: string): Promise<string | null> {
  const client = isEmailOtpCodeEnabled() ? supabase : emailLinkClient();
  if (!client) return "אין חיבור לשרת";
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: authRedirectUrl(), shouldCreateUser: true },
  });
  if (!error) return null;
  return hebrewAuthError(error.message, error.status);
}

export async function verifyEmailCode(email: string, token: string): Promise<string | null> {
  if (!supabase) return "אין חיבור לשרת";
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  return error?.message ?? null;
}

export async function signInWithGoogle(): Promise<string | null> {
  if (!supabase) return "אין חיבור לשרת";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: authRedirectUrl(), queryParams: { prompt: "select_account" } },
  });
  return error?.message ?? null;
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}
