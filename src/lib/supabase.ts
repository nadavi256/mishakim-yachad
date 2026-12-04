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
 * Implicit grant: Google and the email link return the session in the URL hash
 * (`#access_token=`). That works in any browser. PKCE would only work in the
 * browser that requested the link. HashRouter must not see that hash as a route.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(url, anonKey, {
      auth: {
        flowType: "implicit",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/** `https://nadavi256.github.io/mishakim-yachad/` in production. No hash. */
export function authRedirectUrl(): string {
  const origin = typeof window === "undefined" ? "https://nadavi256.github.io" : window.location.origin;
  return `${origin}${import.meta.env.BASE_URL}`;
}

/** Store a hash session, then replace the URL so HashRouter starts at `#/`. */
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
  const dirty =
    window.location.search.includes("code=")
    || hash.includes("access_token=")
    || hash.includes("refresh_token=")
    || hash.includes("error=");
  if (dirty) {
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
  if (!supabase) return "אין חיבור לשרת";
  const { error } = await supabase.auth.signInWithOtp({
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
  if (!supabase || typeof window === "undefined") return "אין חיבור לשרת";
  const redirectTo = window.location.origin + import.meta.env.BASE_URL;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, queryParams: { prompt: "select_account" } },
  });
  return error?.message ?? null;
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}
