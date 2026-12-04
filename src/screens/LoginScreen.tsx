import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthProvider";
import { Phone } from "../components/shell";
import { Brand } from "../components/visuals";
import { useStore } from "../data/store";
import { isEmailOtpCodeEnabled, isGoogleEnabled, isSupabaseConfigured, sendEmailCode, signInWithGoogle, verifyEmailCode } from "../lib/supabase";

export function LoginScreen() {
  const { toast } = useStore();
  const { session } = useAuth();
  const configured = isSupabaseConfigured();
  const codeMode = isEmailOtpCodeEnabled();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);

  async function onSend(event: FormEvent) {
    event.preventDefault();
    if (!email.includes("@")) {
      toast("הזינו כתובת אימייל");
      return;
    }
    setBusy(true);
    const error = await sendEmailCode(email.trim());
    setBusy(false);
    if (error) {
      if (error.includes("שני מיילים")) setRateLimited(true);
      toast(error);
      return;
    }
    setSent(true);
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const error = await verifyEmailCode(email.trim(), code.trim());
    setBusy(false);
    if (error) toast(error);
  }

  return (
    <Phone screen="login" nav={false}>
      <header className="topbar center"><Brand /></header>
      <div className="page-title center">
        <h1>כניסה</h1>
        <p className="sub">עם Google, או עם קישור לאימייל. בלי SMS.</p>
      </div>
      <div className="note-card">
        <p>בני נוער יכולים להירשם. אחרי הכניסה נבקש שם, תאריך לידה, ענפים ואזור. מתחת לגיל 16 צריך לסמן שאישור הורה התקבל.</p>
      </div>
      {isGoogleEnabled() && (
        <div className="form">
          <button type="button" className="btn primary xl" disabled={busy} onClick={() => signInWithGoogle().then((error) => error && toast(error))}>
            <GoogleMark />
            כניסה עם Google
          </button>
        </div>
      )}
      <form className="form" onSubmit={sent && codeMode ? onVerify : sent ? (event) => event.preventDefault() : onSend}>
        <label className="field">אימייל
          <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
        </label>
        {sent && codeMode && (
          <label className="field">הקוד מהמייל
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="123456" required />
          </label>
        )}
        {sent && !codeMode && (
          <div className="note-card">
            <p>שלחנו לך מייל. פתח אותו בטלפון או במחשב הזה ולחץ על הקישור כדי להיכנס.</p>
          </div>
        )}
        {!(sent && !codeMode) && (
          <button className="btn primary" type="submit" disabled={busy || !configured}>
            {busy ? "שולח…" : sent ? "כניסה" : "שליחת קישור למייל"}
          </button>
        )}
        {rateLimited && (
          <div className="note-card">
            <p>אפשר לשלוח רק שני מיילים בשעה בתוכנית החינמית. נסו שוב מאוחר יותר.</p>
          </div>
        )}
        {!configured && <p className="help">בלי כתובת Supabase המסך הזה לא שולח מייל, והאפליקציה נשארת על נתוני דמה.</p>}
        {session && <p className="help">אתם כבר מחוברים.</p>}
        <p className="legal-links">
          <a href={`${import.meta.env.BASE_URL}privacy.html`}>מדיניות פרטיות</a>
          <a href={`${import.meta.env.BASE_URL}terms.html`}>תנאי שימוש</a>
        </p>
      </form>
    </Phone>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z" />
      <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.9 10.7A5.4 5.4 0 0 1 3.6 9c0-.6.1-1.2.3-1.7V5H.9A9 9 0 0 0 0 9c0 1.4.3 2.8.9 4l3-2.3z" />
      <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6A9 9 0 0 0 .9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" />
    </svg>
  );
}
