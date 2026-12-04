import type { SupabaseClient } from "@supabase/supabase-js";
import type { Activity, AppState, Draft, Level, Participation, Profile, UserRole } from "./types";
import { SCHEMA_VERSION } from "./types";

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

export function explainError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("parent approval")) return "מתחת לגיל 16 צריך לסמן שאישור הורה התקבל";
  if (text.includes("invalid birth")) return "תאריך הלידה לא תקין";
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

export async function saveOnboarding(
  client: SupabaseClient,
  userId: string,
  input: { name: string; area: string; birthDate: string; parentApproved: boolean; sports: { sport_id: string; level: Level }[] },
) {
  const { error: rpcError } = await client.rpc("complete_onboarding", {
    p_birth_date: input.birthDate,
    p_parent_approved: input.parentApproved,
  });
  if (rpcError) return { error: explainError(rpcError.message) };
  const { error: profileError } = await client
    .from("profiles")
    .update({ display_name: input.name.trim(), general_area: input.area.trim(), visibility: "public" })
    .eq("user_id", userId);
  if (profileError) return { error: explainError(profileError.message) };
  const { error: deleteError } = await client.from("user_sports").delete().eq("user_id", userId);
  if (deleteError) return { error: explainError(deleteError.message) };
  if (input.sports.length) {
    const { error: sportError } = await client.from("user_sports").insert(
      input.sports.map((sport) => ({ user_id: userId, sport_id: sport.sport_id, level: sport.level })),
    );
    if (sportError) return { error: explainError(sportError.message) };
  }
  return {};
}
