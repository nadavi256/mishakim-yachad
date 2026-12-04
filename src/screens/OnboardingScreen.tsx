import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { Phone } from "../components/shell";
import { Brand } from "../components/visuals";
import { useStore } from "../data/store";
import { SPORTS } from "../data/sports";
import type { Level } from "../data/types";
import { ageYears, isMinor, needsParentConsent } from "../lib/age";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { saveOnboarding } from "../data/live";

export function OnboardingScreen() {
  const navigate = useNavigate();
  const { toast, refresh } = useStore();
  const { session } = useAuth();
  const configured = isSupabaseConfigured();
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [parentApproved, setParentApproved] = useState(false);
  const [sports, setSports] = useState<{ sport_id: string; level: Level }[]>([]);
  const [busy, setBusy] = useState(false);
  const under16 = birthDate ? needsParentConsent(birthDate) : false;
  const minor = birthDate ? isMinor(birthDate) : false;

  function toggleSport(id: string) {
    setSports((current) => current.some((sport) => sport.sport_id === id)
      ? current.filter((sport) => sport.sport_id !== id)
      : [...current, { sport_id: id, level: "beginner" }]);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast("הזינו שם");
      return;
    }
    if (area.trim().length < 2) {
      toast("הזינו עיר או אזור, בלי כתובת בית");
      return;
    }
    if (!birthDate) {
      toast("בחרו תאריך לידה");
      return;
    }
    if (sports.length === 0) {
      toast("בחרו לפחות ענף אחד");
      return;
    }
    if (under16 && !parentApproved) {
      toast("מתחת לגיל 16 צריך לסמן שאישור הורה התקבל");
      return;
    }
    if (!configured || !supabase || !session) {
      toast("צריך להיכנס עם אימייל לפני שמירת הפרופיל");
      return;
    }
    setBusy(true);
    const result = await saveOnboarding(supabase, session.user.id, {
      name,
      area,
      birthDate,
      parentApproved,
      sports,
    });
    setBusy(false);
    if (result.error) {
      toast(result.error);
      return;
    }
    await refresh();
    toast("החשבון מוכן");
    navigate("/");
  }

  return (
    <Phone screen="onboarding" nav={false}>
      <header className="topbar center"><Brand /></header>
      <div className="page-title">
        <h1>השלמת פרופיל</h1>
        <p className="sub">שם, תאריך לידה, ענפים ואזור. אין שער גיל 18.</p>
      </div>
      <form className="form" onSubmit={onSubmit}>
        <label className="field">שם
          <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="field">אזור
          <input value={area} maxLength={80} placeholder="חיפה, קרית אתא…" onChange={(event) => setArea(event.target.value)} required />
        </label>
        <label className="field">תאריך לידה
          <input type="date" value={birthDate} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setBirthDate(event.target.value)} required />
        </label>
        {birthDate && <p className="help">גיל {ageYears(birthDate)}{minor ? " · קטין" : " · בגיר"}</p>}
        {under16 && (
          <label className="check-row">
            <input type="checkbox" checked={parentApproved} onChange={(event) => setParentApproved(event.target.checked)} />
            <span>הורה או אפוטרופוס אישר את השימוש. זה סימון זמני עד שיהיה אימות הורה אמיתי.</span>
          </label>
        )}
        <div className="field">ענפים
          <div className="sheet-grid">
            {SPORTS.map((sport) => {
              const selected = sports.some((item) => item.sport_id === sport.id);
              return (
                <button type="button" key={sport.id} className={selected ? "on" : ""} onClick={() => toggleSport(sport.id)}>
                  {sport.name}
                </button>
              );
            })}
          </div>
        </div>
        {sports.map((sport) => (
          <label key={sport.sport_id} className="field">{SPORTS.find((item) => item.id === sport.sport_id)?.name}
            <select value={sport.level} onChange={(event) => setSports((current) => current.map((item) => item.sport_id === sport.sport_id ? { ...item, level: event.target.value as Level } : item))}>
              <option value="beginner">מתחיל</option>
              <option value="intermediate">בינוני</option>
              <option value="advanced">מתקדם</option>
              <option value="all">כל הרמות</option>
            </select>
          </label>
        ))}
        <div className="note-card">
          <p>לקטין לא מוצגים לאחרים טלפון או מיקום מדויק, רק אזור. אין שיחה פרטית עם בגיר. צ'אט נפתח רק אם שניכם אושרתם לאותה פעילות.</p>
        </div>
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "שומר…" : "המשך"}</button>
      </form>
    </Phone>
  );
}
