import type { SupabaseClient } from "@supabase/supabase-js";
import type { Activity, AppState, Draft, Level, Participation, Profile, UserRole } from "./types";
import { SCHEMA_VERSION } from "./types";
import { ageYears } from "../lib/age";
import { generalArea, sportLevel, type WizardSaveInput } from "./wizard";

const DRAFT_KEY = "mishakim-yachad-live-drafts";

export function emptyState(): AppState {
  return {
    schema: SCHEMA_VERSION,
    profiles: [],
    activities: [],
    participations: [],
    invitations: [],
    messages: [],
    notifications: [],
    savedProfileIds: [],
    followedPublisherIds: [],
    savedActivityIds: [],
    blockedUserIds: [],
    reports: [],
    drafts: readDrafts(),
    idempotency: {},
  };
}

export function readDrafts(): Draft[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Draft[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeDrafts(drafts: Draft[]) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
}

export function columnMissing(message: string): boolean {
  return message.includes("schema cache")
    || message.includes("could not find")
    || message.includes("does not exist")
    || (message.includes("column") && message.includes("profiles"));
}

export function explainError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("parent approval")) return "מתחת לגיל 16 צריך לסמן שאישור הורה התקבל";
  if (text.includes("invalid birth")) return "תאריך הלידה לא תקין";
  if (text.includes("invalid phone")) return "מספר הטלפון לא תקין";
  if (columnMissing(text)) return "שמירת הפרופיל מחכה לעדכון מסד הנתונים. מריצים את המיגרציה ב-Supabase ואז שומרים שוב.";
  if (text.includes("activity full") || text.includes("full")) return "הפעילות מלאה";
  if (text.includes("already started")) return "הפעילות כבר התחילה";
  if (text.includes("blocked")) return "לא ניתן לפעול מול משתמש חסום";
  if (text.includes("sign-in required") || text.includes("jwt")) return "צריך להיכנס שוב";
  if (text.includes("organizer only")) return "רק המארגן יכול לאשר";
  if (text.includes("unavailable")) return "הפעילות לא זמינה";
  return "משהו השתבש. נסו שוב.";
}

type Row = Record<string, unknown>;

function asProfile(row: Row, sports: Profile["sports"]): Profile {
  return {
    user_id: String(row.user_id),
    display_name: String(row.display_name ?? ""),
    bio: String(row.bio ?? ""),
    general_area: String(row.general_area ?? ""),
    role: (row.role === "coach" ? "coach" : "participant") as UserRole,
    role_label: String(row.role_label ?? ""),
    visibility: row.visibility === "public" ? "public" : "private",
    avatar: String(row.avatar ?? ""),
    pronoun: row.pronoun === "f" ? "f" : "m",
    specialty_note: row.specialty_note ? String(row.specialty_note) : undefined,
    sports,
    onboarding_complete: row.onboarding_complete === true,
  };
}

export async function loadLiveState(client: SupabaseClient, userId: string): Promise<AppState> {
  const [profilesRes, sportsRes, activitiesRes, placesRes, peopleRes, messagesRes, blocksRes] = await Promise.all([
    client.from("profiles").select("user_id,display_name,bio,general_area,role,role_label,avatar,pronoun,specialty_note,visibility,onboarding_complete"),
    client.from("user_sports").select("user_id,sport_id,level"),
    client.from("activities").select("*"),
    client.from("meeting_locations").select("*"),
    client.from("participants").select("*"),
    client.from("messages").select("*"),
    client.from("blocks").select("blocked_id").eq("blocker_id", userId),
  ]);
  const failed = [profilesRes, sportsRes, activitiesRes, placesRes, peopleRes, messagesRes, blocksRes].find((res) => res.error);
  if (failed?.error) throw new Error(failed.error.message);

  const sportsByUser = new Map<string, Profile["sports"]>();
  for (const row of (sportsRes.data ?? []) as Row[]) {
    const id = String(row.user_id);
    const list = sportsByUser.get(id) ?? [];
    list.push({ sport_id: String(row.sport_id), level: String(row.level) as Level });
    sportsByUser.set(id, list);
  }
  const profiles = ((profilesRes.data ?? []) as Row[]).map((row) => asProfile(row, sportsByUser.get(String(row.user_id)) ?? []));
  const places = new Map<string, Row>();
  for (const row of (placesRes.data ?? []) as Row[]) places.set(String(row.activity_id), row);

  const activities: Activity[] = [];
  for (const row of (activitiesRes.data ?? []) as Row[]) {
    const place = places.get(String(row.id));
    if (!place) continue;
    activities.push({
      id: String(row.id),
      owner_id: String(row.owner_id),
      sport_id: String(row.sport_id),
      title: String(row.title),
      subtitle: String(row.subtitle ?? ""),
      description: String(row.description ?? ""),
      level: String(row.level) as Level,
      starts_at: String(row.starts_at),
      timezone: "Asia/Jerusalem",
      duration_minutes: row.duration_minutes == null ? null : Number(row.duration_minutes),
      capacity: row.capacity == null ? null : Number(row.capacity),
      cost_amount: Number(row.cost_amount ?? 0),
      currency: "ILS",
      payment_note: String(row.payment_note ?? ""),
      join_policy: row.join_policy === "approval" ? "approval" : "immediate",
      status: String(row.status) as Activity["status"],
      version: Number(row.version ?? 1),
      published_at: row.published_at ? String(row.published_at) : null,
      location: {
        place_name: String(place.place_name ?? ""),
        address: String(place.address ?? ""),
        city: String(place.city ?? ""),
        lat: Number(place.lat),
        lon: Number(place.lon),
        meeting_note: String(place.meeting_note ?? ""),
      },
    });
  }

  const participations: Participation[] = ((peopleRes.data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    activity_id: String(row.activity_id),
    user_id: String(row.user_id),
    status: String(row.status) as Participation["status"],
    request_message: row.request_message ? String(row.request_message) : undefined,
    requested_at: row.requested_at ? String(row.requested_at) : undefined,
    approved_at: row.approved_at ? String(row.approved_at) : undefined,
    cancelled_at: row.cancelled_at ? String(row.cancelled_at) : undefined,
  }));

  return {
    ...emptyState(),
    profiles,
    activities,
    participations,
    messages: ((messagesRes.data ?? []) as Row[]).map((row) => ({
      id: String(row.id),
      activity_id: String(row.activity_id),
      sender_id: String(row.sender_id),
      body: String(row.body),
      created_at: String(row.created_at),
    })),
    blockedUserIds: ((blocksRes.data ?? []) as Row[]).map((row) => String(row.blocked_id)),
    drafts: readDrafts(),
  };
}

export async function publishLive(client: SupabaseClient, userId: string, draft: Draft, key: string) {
  const saved = sessionStorage.getItem(`mishakim-publish:${key}`);
  if (saved) return { activityId: saved };
  const id = `a-${crypto.randomUUID()}`;
  const { error } = await client.from("activities").insert({
    id,
    owner_id: userId,
    sport_id: draft.sport_id,
    title: draft.title.trim(),
    subtitle: draft.description.trim().slice(0, 80) || "פעילות חדשה",
    description: draft.description.trim(),
    level: draft.level,
    starts_at: draft.starts_at,
    timezone: "Asia/Jerusalem",
    duration_minutes: draft.duration_minutes,
    capacity: draft.capacity_mode === "limited" ? draft.capacity : null,
    cost_amount: draft.cost_mode === "paid" ? draft.cost_amount : 0,
    currency: "ILS",
    payment_note: draft.cost_mode === "paid" ? draft.payment_note || "התשלום מתואם מחוץ לאפליקציה." : "",
    join_policy: draft.join_policy,
    status: "published",
    published_at: new Date().toISOString(),
  });
  if (error) return { error: explainError(error.message) };
  const { error: placeError } = await client.from("meeting_locations").insert({
    activity_id: id,
    place_name: draft.place_name.trim(),
    address: draft.address.trim(),
    city: draft.city,
    lat: draft.lat,
    lon: draft.lon,
    meeting_note: draft.meeting_note.trim(),
  });
  if (placeError) return { error: explainError(placeError.message) };
  sessionStorage.setItem(`mishakim-publish:${key}`, id);
  writeDrafts(readDrafts().filter((item) => item.id !== draft.id));
  return { activityId: id };
}

export interface LoadedWizard {
  migrationMissing: boolean;
  onboardingComplete: boolean;
  firstName: string;
  lastName: string;
  age: number | null;
  phone: string;
  email: string;
  gender: string;
  isParent: boolean;
  region: string;
  city: string;
  sports: string[];
  genderPref: string;
  times: string[];
  levels: string[];
  children: {
    id: string;
    firstName: string;
    age: number;
    gender: "boy" | "girl" | "";
    sports: string[];
    levels: string[];
    genderPref: string;
  }[];
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

/** Owner profile, private contact, and that parent's children. Missing columns mean the migration is not applied yet. */
export async function loadWizard(client: SupabaseClient, userId: string): Promise<LoadedWizard> {
  const empty: LoadedWizard = {
    migrationMissing: false,
    onboardingComplete: false,
    firstName: "",
    lastName: "",
    age: null,
    phone: "",
    email: "",
    gender: "",
    isParent: false,
    region: "",
    city: "",
    sports: [],
    genderPref: "",
    times: [],
    levels: [],
    children: [],
  };
  const profileRes = await client
    .from("profiles")
    .select("first_name,last_name,gender,is_parent,region,city,sports,gender_pref,times,levels,onboarding_complete")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileRes.error) {
    if (columnMissing(profileRes.error.message.toLowerCase())) return { ...empty, migrationMissing: true };
    throw new Error(profileRes.error.message);
  }
  const contactRes = await client.rpc("my_contact");
  const childrenRes = await client
    .from("children")
    .select("id,first_name,age,gender,sports,levels,gender_pref")
    .eq("parent_id", userId);
  const extraErrors = [contactRes.error, childrenRes.error].filter((error) => error != null);
  const missing = extraErrors.some((error) => columnMissing(error.message.toLowerCase()));
  const unexpected = extraErrors.find((error) => !columnMissing(error.message.toLowerCase()));
  if (unexpected) throw new Error(unexpected.message);
  const row = (profileRes.data ?? {}) as Row;
  const contact = (contactRes.data ?? {}) as Row;
  const birth = contact.birth_date ? String(contact.birth_date) : "";
  return {
    migrationMissing: missing,
    onboardingComplete: row.onboarding_complete === true,
    firstName: String(row.first_name ?? ""),
    lastName: String(row.last_name ?? ""),
    age: birth ? ageYears(birth) : null,
    phone: String(contact.phone ?? ""),
    email: String(contact.email ?? ""),
    gender: String(row.gender ?? ""),
    isParent: row.is_parent === true,
    region: String(row.region ?? ""),
    city: String(row.city ?? ""),
    sports: textList(row.sports),
    genderPref: String(row.gender_pref ?? ""),
    times: textList(row.times),
    levels: textList(row.levels),
    children: ((childrenRes.data ?? []) as Row[]).map((child) => ({
      id: String(child.id),
      firstName: String(child.first_name ?? ""),
      age: Number(child.age ?? 9),
      gender: child.gender === "girl" ? "girl" : child.gender === "boy" ? "boy" : "",
      sports: textList(child.sports),
      levels: textList(child.levels),
      genderPref: String(child.gender_pref ?? ""),
    })),
  };
}

export async function saveWizard(client: SupabaseClient, userId: string, input: WizardSaveInput) {
  const display = `${input.firstName.trim()} ${input.lastName.trim()}`.trim().slice(0, 80);
  const { error: profileError } = await client
    .from("profiles")
    .update({
      display_name: display,
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      gender: input.gender || null,
      is_parent: input.isParent,
      region: input.region,
      city: input.city.trim(),
      sports: input.sports,
      gender_pref: input.genderPref || null,
      times: input.times,
      levels: input.levels,
      general_area: generalArea(input.city, input.region),
      pronoun: input.gender === "woman" ? "f" : "m",
      visibility: "private",
    })
    .eq("user_id", userId);
  if (profileError) return { error: explainError(profileError.message) };

  const { error: rpcError } = await client.rpc("complete_onboarding", {
    p_birth_date: input.birthDate,
    p_parent_approved: input.parentApproved,
  });
  if (rpcError) return { error: explainError(rpcError.message) };

  const { error: contactError } = await client.rpc("save_my_contact", {
    p_phone: input.phone.trim(),
    p_email: input.email.trim(),
  });
  if (contactError) return { error: explainError(contactError.message) };

  const { error: clearError } = await client.from("children").delete().eq("parent_id", userId);
  if (clearError) return { error: explainError(clearError.message) };
  if (input.isParent && input.children.length) {
    const { error: childError } = await client.from("children").insert(
      input.children.map((child) => ({
        parent_id: userId,
        first_name: child.firstName.trim(),
        age: child.age,
        gender: child.gender,
        sports: child.sports,
        levels: child.levels,
        gender_pref: child.genderPref || null,
      })),
    );
    if (childError) return { error: explainError(childError.message) };
  }

  const level = sportLevel(input.levels);
  const { error: deleteError } = await client.from("user_sports").delete().eq("user_id", userId);
  if (deleteError) return { error: explainError(deleteError.message) };
  const { error: sportError } = await client.from("user_sports").insert(
    input.sports.map((sportId) => ({ user_id: userId, sport_id: sportId, level })),
  );
  if (sportError) return { error: explainError(sportError.message) };
  return {};
}
