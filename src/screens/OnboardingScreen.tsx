import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { useStore } from "../data/store";
import { explainError, loadWizard, saveWizard } from "../data/live";
import {
  ADULT_GENDERS,
  ADULT_MAX_AGE,
  ADULT_MIN_AGE,
  ADULT_PREFS,
  CHILD_GENDERS,
  CHILD_MAX_AGE,
  CHILD_MIN_AGE,
  CHILD_PREFS,
  LEVELS,
  REGIONS,
  TIMES,
  WIZARD_SPORTS,
  levelLabel,
  matchingGames,
  phoneDigits,
  prefLabel,
  regionLabel,
  sportEmoji,
  sportLabel,
} from "../data/wizard";
import { birthDateFromAge } from "../lib/age";
import { LEVEL_SHORT, formatWhen } from "../lib/format";
import { supabase } from "../lib/supabase";
import type { Level } from "../data/types";

type Step = 1 | 2 | 3 | "done";
type AdultGender = "" | "woman" | "man" | "other";
type ChildGender = "" | "boy" | "girl";

interface ChildDraft {
  id: string;
  firstName: string;
  age: number;
  gender: ChildGender;
  sports: string[];
  levels: string[];
  genderPref: string;
}

function blankChild(): ChildDraft {
  return { id: crypto.randomUUID(), firstName: "", age: 9, gender: "", sports: [], levels: [], genderPref: "" };
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function OnboardingScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editing = params.get("edit") === "1";
  const { session } = useAuth();
  const { toast, refresh, state } = useStore();
  const [booting, setBooting] = useState(true);
  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [age, setAge] = useState(28);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState<AdultGender>("");
  const [isParent, setIsParent] = useState(false);
  const [children, setChildren] = useState<ChildDraft[]>([]);
  const [subject, setSubject] = useState("self");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [sports, setSports] = useState<string[]>([]);
  const [genderPref, setGenderPref] = useState("");
  const [times, setTimes] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);

  useEffect(() => {
    if (!supabase || !session) {
      setBooting(false);
      return;
    }
    const account = session;
    let cancelled = false;
    loadWizard(supabase, account.user.id)
      .then((loaded) => {
        if (cancelled) return;
        const meta = account.user.user_metadata ?? {};
        const full = String(meta.full_name || meta.name || "").trim();
        const parts = full.split(/\s+/).filter(Boolean);
        setMigrationMissing(loaded.migrationMissing);
        setFirstName(loaded.firstName || parts[0] || "");
        setLastName(loaded.lastName || (loaded.firstName ? "" : parts.slice(1).join(" ")));
        setAge(loaded.age == null ? 28 : Math.min(ADULT_MAX_AGE, Math.max(ADULT_MIN_AGE, loaded.age)));
        setPhone(loaded.phone);
        setEmail(loaded.email || account.user.email || "");
        setGender((loaded.gender || "") as AdultGender);
        setIsParent(loaded.isParent);
        setChildren(loaded.children);
        setRegion(loaded.region);
        setCity(loaded.city);
        setSports(loaded.sports);
        setGenderPref(loaded.genderPref);
        setTimes(loaded.times);
        setLevels(loaded.levels);
        const trained = loaded.children.find((child) => child.sports.length > 0);
        setSubject(trained ? `child:${trained.id}` : loaded.isParent ? "parent" : "self");
        if (!editing && loaded.onboardingComplete) setStep("done");
        setBooting(false);
      })
      .catch((error: Error) => {
        if (cancelled) return;
        toast(explainError(error.message));
        setBooting(false);
      });
    return () => {
      cancelled = true;
    };
    // Reload only when the signed-in user changes. `toast` is recreated every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, editing]);

  function chooseParent(yes: boolean) {
    setIsParent(yes);
    if (yes && children.length === 0) setChildren([blankChild()]);
    if (yes) setSubject("parent");
    if (!yes) setSubject("self");
  }

  function patchChild(id: string, patch: Partial<ChildDraft>) {
    setChildren((current) => current.map((child) => (child.id === id ? { ...child, ...patch } : child)));
  }

  function validateStep1(): boolean {
    if (firstName.trim().length < 2 || lastName.trim().length < 2 || phoneDigits(phone).length < 9) {
      toast("נא למלא את כל שדות החובה");
      return false;
    }
    if (email.trim() && !email.includes("@")) {
      toast("נא למלא את כל שדות החובה");
      return false;
    }
    if (isParent) {
      const bad = children.some((child) => child.firstName.trim().length < 2 || (child.gender !== "boy" && child.gender !== "girl"));
      if (bad || children.length === 0) {
        toast("נא למלא את כל שדות החובה");
        return false;
      }
    }
    return true;
  }

  function validateStep2(): boolean {
    if (!region || city.trim().length < 2 || sports.length === 0) {
      toast("נא למלא את כל שדות החובה");
      return false;
    }
    return true;
  }

  function validateStep3(): boolean {
    if (times.length === 0 || levels.length === 0) {
      toast("נא למלא את כל שדות החובה");
      return false;
    }
    return true;
  }

  async function finish() {
    if (!validateStep3()) return;
    if (!supabase || !session) {
      if (import.meta.env.DEV) {
        setStep("done");
        return;
      }
      toast("צריך להיכנס לפני שמירת הפרופיל");
      return;
    }
    const forChild = subject.startsWith("child:") ? subject.slice(6) : "";
    setBusy(true);
    const result = await saveWizard(supabase, session.user.id, {
      firstName,
      lastName,
      birthDate: birthDateFromAge(age),
      parentApproved: false,
      phone,
      email,
      gender,
      isParent,
      region,
      city,
      sports,
      genderPref,
      times,
      levels,
      children: isParent
        ? children.map((child) => ({
            firstName: child.firstName,
            age: child.age,
            gender: child.gender === "girl" ? "girl" : "boy",
            sports: child.id === forChild ? sports : [],
            levels: child.id === forChild ? levels : [],
            genderPref: child.id === forChild ? genderPref : "",
          }))
        : [],
    });
    setBusy(false);
    if (result.error) {
      toast(result.error);
      if (result.error.includes("מסד הנתונים")) setMigrationMissing(true);
      return;
    }
    await refresh();
    setStep("done");
  }

  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
  const forChild = subject.startsWith("child:");
  const prefs = forChild ? CHILD_PREFS : ADULT_PREFS;
  const progress = step === 1 ? 34 : step === 2 ? 67 : 100;
  const games = matchingGames(
    state.activities.map((activity) => ({
      id: activity.id,
      title: activity.title,
      sport_id: activity.sport_id,
      level: activity.level,
      status: activity.status,
      starts_at: activity.starts_at,
      city: activity.location.city,
    })),
    sports,
    city,
  );

  return (
    <div className="stage">
      <div className="phone wiz" data-screen="onboarding">
        <header className="wiz-head">
          <div className="wiz-head-row">
            <div>
              <div className="wiz-pill">{step === "done" ? "הושלם!" : `שלב ${step} מתוך 3`}</div>
              <strong>משחקים יחד</strong>
              <p>מוצאים שותפים לספורט</p>
            </div>
            <span className="wiz-mark" aria-hidden="true">🏋️</span>
          </div>
          <div className="wiz-track"><span style={{ width: `${progress}%` }} /></div>
        </header>
        <div className="scroll" data-scroll>
          {booting ? <p className="wiz-boot">טוען…</p> : (
            <>
              {migrationMissing && step !== "done" && (
                <p className="wiz-note">שמירת הפרופיל תעבוד אחרי שמריצים את מיגרציית האשף ב-Supabase.</p>
              )}
              {step === 1 && (
                <section className="wiz-step">
                  <h1>בוא נכיר! 👋</h1>
                  <p className="wiz-sub">הפרטים שלך נשמרים אוטומטית כדי להתאים לך פרטנרים</p>
                  <div className="wiz-split">
                    <Field label="שם פרטי" required value={firstName} onChange={setFirstName} />
                    <Field label="שם משפחה" required value={lastName} onChange={setLastName} />
                  </div>
                  <SliderCard label="גיל" min={ADULT_MIN_AGE} max={ADULT_MAX_AGE} value={age} onChange={setAge} mid={45} />
                  <Field label="מספר טלפון" required value={phone} onChange={setPhone} placeholder="050-0000000" icon="📞" type="tel" />
                  <Field label="אימייל (אופציונלי)" value={email} onChange={setEmail} placeholder="name@example.com" icon="✉️" type="email" />
                  <p className="wiz-label">מין</p>
                  <div className="wiz-grid cols-3">
                    {ADULT_GENDERS.map((item) => (
                      <button type="button" key={item.id} className={gender === item.id ? "wiz-choice on" : "wiz-choice"} onClick={() => setGender(item.id)}>
                        <span>{item.emoji}</span>{item.label}
                      </button>
                    ))}
                  </div>
                  <div className="wiz-card">
                    <p className="wiz-label">הורה של ילד?</p>
                    <div className="wiz-grid cols-2">
                      <button type="button" className={isParent ? "wiz-choice on" : "wiz-choice"} onClick={() => chooseParent(true)}>כן, הורה 😊</button>
                      <button type="button" className={!isParent ? "wiz-choice on" : "wiz-choice"} onClick={() => chooseParent(false)}>לא</button>
                    </div>
                  </div>
                  {isParent && (
                    <>
                      <div className="wiz-shield">
                        <span aria-hidden="true">🛡️</span>
                        <p>הפרטים שלך נשמרו כהורה מלווה! כעת הוסף את פרטי הילד/ה כדי שנוכל להתאים פעילות ספורט או חוגי הורים וילדים באזורכם.</p>
                      </div>
                      {children.map((child, index) => (
                        <article key={child.id} className="wiz-card wiz-child">
                          <header>
                            <b><i>{index + 1}</i> פרטי הילד/ה</b>
                            {index > 0 && (
                              <button type="button" className="wiz-link" onClick={() => setChildren((current) => current.filter((item) => item.id !== child.id))}>הסר</button>
                            )}
                          </header>
                          <Field label="שם פרטי של הילד/ה" required value={child.firstName} onChange={(value) => patchChild(child.id, { firstName: value })} />
                          <SliderCard label="גיל הילד/ה" min={CHILD_MIN_AGE} max={CHILD_MAX_AGE} value={child.age} onChange={(value) => patchChild(child.id, { age: value })} mid={10} />
                          <p className="wiz-label">מין הילד/ה</p>
                          <div className="wiz-grid cols-2">
                            {CHILD_GENDERS.map((item) => (
                              <button type="button" key={item.id} className={child.gender === item.id ? "wiz-choice on" : "wiz-choice"} onClick={() => patchChild(child.id, { gender: item.id })}>
                                <span>{item.emoji}</span>{item.label}
                              </button>
                            ))}
                          </div>
                        </article>
                      ))}
                      <button type="button" className="wiz-add" onClick={() => setChildren((current) => [...current, blankChild()])}>＋ הוסף ילד/ה נוסף/ת</button>
                    </>
                  )}
                </section>
              )}
              {step === 2 && (
                <section className="wiz-step">
                  <div className="wiz-banner">
                    <div>
                      <b>{fullName}{isParent ? " (הורה)" : ""}</b>
                      <span>גיל {age}</span>
                    </div>
                    <i>{firstName.trim().slice(0, 1) || "מ"}</i>
                    <em>פרטים שמורים ✓</em>
                  </div>
                  <h1>איפה ומה מתאמנים, {firstName.trim()}? 🏃‍♂️</h1>
                  <p className="wiz-sub">בחר אזור מגורים, מיקום מדויק וענפי ספורט מועדפים</p>
                  {isParent && children.length > 0 && (
                    <>
                      <p className="wiz-label">עבור מי מחפשים אימון כעת?</p>
                      <div className="wiz-grid cols-3">
                        <button type="button" className={subject === "parent" ? "wiz-choice on" : "wiz-choice"} onClick={() => setSubject("parent")}>הורה</button>
                        <button type="button" className={forChild ? "wiz-choice on" : "wiz-choice"} onClick={() => setSubject(`child:${children[0].id}`)}>ילד/ה</button>
                        <button type="button" className={subject === "self" ? "wiz-choice on" : "wiz-choice"} onClick={() => setSubject("self")}>עבורי בלבד</button>
                      </div>
                      {forChild && children.length > 1 && (
                        <div className="wiz-grid cols-2">
                          {children.map((child) => (
                            <button type="button" key={child.id} className={subject === `child:${child.id}` ? "wiz-choice on" : "wiz-choice"} onClick={() => setSubject(`child:${child.id}`)}>
                              {child.firstName.trim() || "ילד/ה"}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  <p className="wiz-label">אזור מגורים <i>*</i></p>
                  <div className="wiz-grid cols-2">
                    {REGIONS.map((item) => (
                      <button type="button" key={item.id} className={region === item.id ? "wiz-choice on" : "wiz-choice"} onClick={() => setRegion(item.id)}>
                        📍 {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="wiz-place">
                    <p className="wiz-label">מיקום מדויק באזור {regionLabel(region) || "…"} <i>*</i></p>
                    <div className="wiz-input">
                      <input value={city} placeholder="לדוגמה: חיפה - כרמל, תל אביב, פארק הירקון..." onChange={(event) => setCity(event.target.value)} />
                      <span aria-hidden="true">➤</span>
                    </div>
                    <small>רשום עיר, יישוב או שכונה כדי שנמצא שותפים קרובים אליך</small>
                  </div>
                  <p className="wiz-label">סוג ספורט <i>*</i></p>
                  <p className="wiz-hint">ניתן לבחור כמה</p>
                  <div className="wiz-grid cols-3">
                    {WIZARD_SPORTS.map((sport) => (
                      <button type="button" key={sport.id} className={sports.includes(sport.id) ? "wiz-choice tall on" : "wiz-choice tall"} onClick={() => setSports((current) => toggle(current, sport.id))}>
                        <span>{sport.emoji}</span>{sport.label}
                      </button>
                    ))}
                  </div>
                  <p className="wiz-label">העדפה לאימון עם נשים או גברים</p>
                  <div className="wiz-grid cols-3">
                    {prefs.map((item) => (
                      <button type="button" key={item.id} className={genderPref === item.id ? "wiz-choice on" : "wiz-choice"} onClick={() => setGenderPref(item.id)}>{item.label}</button>
                    ))}
                  </div>
                </section>
              )}
              {step === 3 && (
                <section className="wiz-step">
                  <div className="wiz-strip">
                    <span>מתאמן: {firstName.trim() || fullName}</span>
                    <button type="button" onClick={() => setStep(1)}>ערוך פרטים</button>
                  </div>
                  <h1>זמינות ורמת אימון 🎯</h1>
                  <p className="wiz-sub">השלב האחרון להתאמה מדויקת של פרטנרים</p>
                  <p className="wiz-label">מתי נוח לך להתאמן?</p>
                  <p className="wiz-hint">בחירה מרובה</p>
                  <div className="wiz-grid cols-2">
                    {TIMES.map((time) => (
                      <button type="button" key={time.id} className={times.includes(time.id) ? "wiz-choice tall on" : "wiz-choice tall"} onClick={() => setTimes((current) => toggle(current, time.id))}>
                        <span>{time.emoji}</span>
                        <b>{time.label}</b>
                        <small dir="ltr">{time.hours}</small>
                      </button>
                    ))}
                  </div>
                  <div className="wiz-card">
                    <div className="wiz-card-top">
                      <p className="wiz-label">מה הרמה שלך?</p>
                      <button type="button" className="wiz-all" onClick={() => setLevels(LEVELS.map((level) => level.id))}>סמן הכול ✓</button>
                    </div>
                    <p className="wiz-hint">תגדיר את הרמה שלך שנמצא לך שותפים ברמה שלך. אם אתה רוצה להתאמן עם כולם אז תסמן הכול.</p>
                    <div className="wiz-grid cols-3">
                      {LEVELS.map((level) => (
                        <button type="button" key={level.id} className={levels.includes(level.id) ? "wiz-choice tall on" : "wiz-choice tall"} onClick={() => setLevels((current) => toggle(current, level.id))}>
                          <span>{level.emoji}</span>{level.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
              {step === "done" && (
                <section className="wiz-step wiz-done">
                  <div className="wiz-check" aria-hidden="true">✓</div>
                  <h1>הפרופיל מוכן!</h1>
                  <p className="wiz-sub">כך הפרטים יופיעו בהתאמות עבור שותפים לאימון</p>
                  <article className="wiz-summary">
                    <header>
                      <div>
                        <b>{fullName}{isParent ? " (הורה)" : ""}</b>
                        <span>גיל {age}</span>
                        <p>📍 {city.trim()} ({regionLabel(region)})</p>
                      </div>
                      <i>{firstName.trim().slice(0, 1) || "מ"}</i>
                    </header>
                    <div className="wiz-summary-grid">
                      <div>
                        <small>רמת אימון מבוקשת</small>
                        <b>{levels.map(levelLabel).join(" · ") || "—"}</b>
                      </div>
                    </div>
                    <div className="wiz-chips">
                      {sports.map((id) => <span key={id}>{sportEmoji(id)} {sportLabel(id)}</span>)}
                    </div>
                    <p>העדפה: {prefLabel(genderPref, forChild) || "ללא העדפה"}</p>
                    <p>זמנים: {times.length === 0 ? "—" : times.map((id, index) => {
                      const time = TIMES.find((item) => item.id === id);
                      if (!time) return null;
                      return <span key={id}>{index > 0 && " · "}{time.label} <bdi dir="ltr">{time.hours}</bdi></span>;
                    })}</p>
                  </article>
                  <p className="wiz-private">הטלפון והאימייל לא מוצגים לאחרים. רק אתה רואה.</p>
                  {isParent && children.map((child) => (
                    <article key={child.id} className="wiz-card wiz-child-summary">
                      <b>{child.firstName.trim()}</b>
                      <p>גיל {child.age} · {child.gender === "girl" ? "בת" : "בן"}</p>
                      <small>הפרטים האלה גלויים רק לך, להורה. לילד/ה אין כניסה משלו.</small>
                    </article>
                  ))}
                  <h2>✨ התאמות שמצאנו ב{city.trim() || "אזור"}:</h2>
                  <p className="wiz-hint">פעילויות פתוחות שמתאימות לענף ולאזור. בלי פרופילים של אנשים אחרים.</p>
                  {games.length === 0 ? (
                    <div className="wiz-empty">
                      <p>עדיין אין פעילויות פתוחות באזור לענפים שבחרת. אפשר לפרסם את הראשונה.</p>
                      <Link className="wiz-next" to="/publish/1">פרסום פעילות</Link>
                    </div>
                  ) : games.map((game) => (
                    <Link key={game.id} className="wiz-game" to={`/activity/${game.id}`}>
                      <span>{sportEmoji(game.sport_id)}</span>
                      <div>
                        <b>{game.title}</b>
                        <small>{sportLabel(game.sport_id)} · {game.city} · רמה: {LEVEL_SHORT[game.level as Level] ?? levelLabel(game.level)}</small>
                        <small>{formatWhen(game.starts_at)}</small>
                      </div>
                    </Link>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
        {!booting && (
          <footer className="wiz-bar">
            {step === 1 && <button type="button" className="wiz-next" onClick={() => validateStep1() && setStep(2)}>המשך לשלב הבא <i>←</i></button>}
            {step === 2 && (
              <div className="wiz-bar-row">
                <button type="button" className="wiz-next" onClick={() => validateStep2() && setStep(3)}>המשך לשלב האחרון <i>←</i></button>
                <button type="button" className="wiz-back" onClick={() => setStep(1)}>חזור <i>→</i></button>
              </div>
            )}
            {step === 3 && (
              <div className="wiz-bar-row">
                <button type="button" className="wiz-next" disabled={busy} onClick={() => void finish()}>{busy ? "שומר…" : "מצא לי שותפים לאימון!"} <i>✨</i></button>
                <button type="button" className="wiz-back" onClick={() => setStep(2)}>חזור <i>→</i></button>
              </div>
            )}
            {step === "done" && (
              <>
                <button type="button" className="wiz-next" onClick={() => navigate("/")}>כניסה לאפליקציה <i>←</i></button>
                <button type="button" className="wiz-edit" onClick={() => setStep(1)}>✏️ עריכת פרטים</button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  value,
  onChange,
  placeholder,
  icon,
  type = "text",
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  icon?: string;
  type?: string;
}) {
  return (
    <label className="wiz-field">
      <span>{label}{required && <i> *</i>}</span>
      <div className="wiz-input">
        <input dir={type === "tel" || type === "email" ? "ltr" : undefined} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
        {icon && <span aria-hidden="true">{icon}</span>}
      </div>
    </label>
  );
}

function SliderCard({
  label,
  min,
  max,
  value,
  onChange,
  mid,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  mid: number;
}) {
  return (
    <div className="wiz-slider">
      <div className="wiz-slider-top">
        <span>{label} <i>*</i></span>
        <b>{value}</b>
      </div>
      <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <div className="wiz-scale"><span>{min}</span><span>{mid}</span><span>{max}</span></div>
    </div>
  );
}
