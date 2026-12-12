import type { Level } from "./types";

/** Adult slider floor. Matches the age that does not need the under-16 parent flag. */
export const ADULT_MIN_AGE = 16;
export const ADULT_MAX_AGE = 80;
export const CHILD_MIN_AGE = 4;
export const CHILD_MAX_AGE = 17;

export const REGIONS = [
  { id: "north", label: "צפון" },
  { id: "center", label: "מרכז" },
  { id: "shfela", label: "שפלה" },
  { id: "south", label: "דרום" },
] as const;

export const WIZARD_SPORTS = [
  { id: "running", emoji: "🏃", label: "ריצה" },
  { id: "fitness", emoji: "🏋️", label: "חדר כושר" },
  { id: "walking", emoji: "🚶", label: "הליכה" },
  { id: "soccer", emoji: "⚽", label: "כדורגל" },
  { id: "basketball", emoji: "🏀", label: "כדורסל" },
  { id: "tennis", emoji: "🎾", label: "טניס / פאדל" },
  { id: "cycling", emoji: "🚴", label: "אופניים" },
  { id: "yoga", emoji: "🧘", label: "יוגה / פילאטיס" },
  { id: "swimming", emoji: "🏊", label: "שחייה" },
] as const;

export const TIMES = [
  { id: "morning", emoji: "🌅", label: "בוקר", hours: "06:00 - 11:00" },
  { id: "noon", emoji: "☀️", label: "צהריים", hours: "11:00 - 16:00" },
  { id: "evening", emoji: "🌆", label: "אחה״צ וערב", hours: "16:00 - 22:00" },
  { id: "weekend", emoji: "🗓️", label: "סופי שבוע", hours: "שישי - שבת" },
] as const;

export const LEVELS = [
  { id: "beginner", emoji: "🌱", label: "מתחיל" },
  { id: "intermediate", emoji: "⚡", label: "בינוני" },
  { id: "advanced", emoji: "🔥", label: "מתקדם" },
] as const;

export const ADULT_GENDERS = [
  { id: "woman", emoji: "👩", label: "אישה" },
  { id: "man", emoji: "👨", label: "גבר" },
  { id: "other", emoji: "✨", label: "אחר" },
] as const;

export const CHILD_GENDERS = [
  { id: "boy", emoji: "👦", label: "בן" },
  { id: "girl", emoji: "👧", label: "בת" },
] as const;

export const ADULT_PREFS = [
  { id: "women", label: "נשים בלבד" },
  { id: "men", label: "גברים בלבד" },
  { id: "any", label: "ללא העדפה" },
] as const;

export const CHILD_PREFS = [
  { id: "women", label: "בנות בלבד" },
  { id: "men", label: "בנים בלבד" },
  { id: "any", label: "קבוצה מעורבת" },
] as const;

export type RegionId = (typeof REGIONS)[number]["id"];
export type SportId = (typeof WIZARD_SPORTS)[number]["id"];
export type TimeId = (typeof TIMES)[number]["id"];
export type LevelId = (typeof LEVELS)[number]["id"];

export interface WizardChildInput {
  firstName: string;
  age: number;
  gender: "boy" | "girl";
  sports: string[];
  levels: string[];
  genderPref: string;
}

export interface WizardSaveInput {
  firstName: string;
  lastName: string;
  birthDate: string;
  parentApproved: boolean;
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
  children: WizardChildInput[];
}

export interface MatchableGame {
  id: string;
  title: string;
  sport_id: string;
  level: string;
  status: string;
  starts_at: string;
  city: string;
}

export function regionLabel(id: string): string {
  return REGIONS.find((region) => region.id === id)?.label ?? "";
}

export function sportLabel(id: string): string {
  return WIZARD_SPORTS.find((sport) => sport.id === id)?.label ?? id;
}

export function sportEmoji(id: string): string {
  return WIZARD_SPORTS.find((sport) => sport.id === id)?.emoji ?? "🏅";
}

export function timeLabel(id: string): string {
  const time = TIMES.find((item) => item.id === id);
  return time ? `${time.label} ${time.hours}` : id;
}

export function levelLabel(id: string): string {
  return LEVELS.find((level) => level.id === id)?.label ?? id;
}

export function prefLabel(id: string, forChild: boolean): string {
  const list = forChild ? CHILD_PREFS : ADULT_PREFS;
  return list.find((item) => item.id === id)?.label ?? "";
}

export function generalArea(city: string, regionId: string): string {
  const region = regionLabel(regionId);
  const text = region ? `${city.trim()} (${region})` : city.trim();
  return text.slice(0, 80);
}

export function sportLevel(levels: string[]): Level {
  if (levels.length === 1) {
    const only = levels[0];
    if (only === "beginner" || only === "intermediate" || only === "advanced") return only;
  }
  return "all";
}

export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Open games whose sport and city overlap the profile. No other people. */
export function matchingGames(games: MatchableGame[], sports: string[], city: string, now = new Date()): MatchableGame[] {
  const place = city.trim();
  if (place.length < 2 || sports.length === 0) return [];
  return games.filter((game) => {
    if (game.status !== "published") return false;
    if (Number.isNaN(new Date(game.starts_at).getTime()) || new Date(game.starts_at).getTime() <= now.getTime()) return false;
    if (!sports.includes(game.sport_id)) return false;
    const gameCity = game.city.trim();
    if (gameCity.length < 2) return false;
    return place.includes(gameCity) || gameCity.includes(place);
  });
}
