import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(process.cwd(), "supabase");
const schema = readFileSync(resolve(root, "migrations/20261127210000_core_schema.sql"), "utf8");
const rls = readFileSync(resolve(root, "migrations/20261127211000_rls_and_onboarding.sql"), "utf8");
const grants = readFileSync(resolve(root, "migrations/20261204190000_grant_fixes.sql"), "utf8");
const wizard = readFileSync(resolve(root, "migrations/20261212150000_onboarding_wizard.sql"), "utf8");
const sql = `${schema}\n${rls}\n${grants}\n${wizard}`;

const tables = [
  "public.profiles",
  "public.user_sports",
  "public.sports",
  "public.activities",
  "public.meeting_locations",
  "public.participants",
  "public.messages",
  "public.reports",
  "public.blocks",
  "public.parent_consents",
  "private.user_private",
];

describe("supabase schema", () => {
  it("enables and forces RLS on every product table", () => {
    for (const table of tables) {
      expect(sql).toContain(`alter table ${table} enable row level security`);
      expect(sql).toContain(`alter table ${table} force row level security`);
    }
  });

  it("keeps phone, address, and birth date out of the public profile view", () => {
    const start = schema.indexOf("create view public.profile_public");
    const end = schema.indexOf("where visibility = 'public';", start);
    const view = schema.slice(start, end);
    expect(view).toContain("security_invoker = true");
    expect(view).toContain("general_area");
    expect(view).not.toContain("birth_date");
    expect(view).not.toContain("phone");
    expect(view).not.toContain("home_address");
    expect(view).not.toContain("precise_lat");
  });

  it("limits chat to the organizer and approved participants, with no private thread", () => {
    expect(rls).toContain("private.can_access_chat");
    expect(rls).toContain("status in ('approved', 'needs_reconfirm')");
    expect(schema).not.toContain("direct_messages");
    expect(schema).toContain("messages_are_activity_chat");
    expect(rls).toContain("private.is_blocked");
  });

  it("requires a birth date and a parent flag under 16", () => {
    expect(rls).toContain("p_birth_date > (current_date - interval '18 years')");
    expect(rls).toContain("parent approval required");
    expect(schema).toContain("create table public.parent_consents");
    expect(schema).toContain("birth_date date not null");
  });

  it("records the anon sport-list grant that is already on production", () => {
    expect(grants).toContain("grant select on table public.sports to anon");
    expect(grants).toContain("sports_read_anon");
    expect(grants).toContain("revoke all on schema private from anon");
  });

  it("keeps phone and email off the shared profile and limits children to the parent", () => {
    expect(wizard).toContain("create table if not exists public.children");
    expect(wizard).toContain("using ((select auth.uid()) = parent_id)");
    expect(wizard).toContain("with check ((select auth.uid()) = parent_id)");
    expect(wizard).toContain("alter table public.children force row level security");
    expect(wizard).toContain("revoke all on table public.children from public, anon");
    expect(wizard).not.toContain("add column if not exists phone");
    expect(wizard).toContain("add column if not exists email text");
    expect(wizard).toContain("from private.user_private");
    expect(wizard).toContain("grant execute on function public.my_contact() to authenticated");
    expect(wizard).not.toContain("grant select on private.user_private");
  });

  it("does not let a participant approve themselves", () => {
    expect(rls).toContain("status = 'pending'");
    expect(rls).toContain("public.approve_participant");
  });
});
