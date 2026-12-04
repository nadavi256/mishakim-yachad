import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "../auth/AuthProvider";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { explainError, loadLiveState, publishLive, readDrafts, writeDrafts, emptyState } from "./live";
import type { MemoryRepository } from "./memoryRepository";
import { CURRENT_USER_ID, type AppState, type Draft, type Profile, type Report } from "./types";

interface Toast {
  id: number;
  text: string;
}

interface PublishResult {
  activityId?: string;
  error?: string;
}

interface JoinResult {
  error?: string;
  status?: string;
}

interface StoreValue {
  state: AppState;
  live: boolean;
  loading: boolean;
  loadError: string | null;
  currentUserId: string | null;
  toasts: Toast[];
  toast: (text: string) => void;
  refresh: () => Promise<void>;
  reset: () => void;
  saveDraft: (draft: Draft) => void;
  discardDraft: (id: string) => void;
  publish: (draft: Draft, key: string, now?: Date) => Promise<PublishResult>;
  join: (activityId: string, message?: string, now?: Date) => Promise<JoinResult>;
  cancelParticipation: (activityId: string, now?: Date) => Promise<{ error?: string }>;
  acceptInvitation: (id: string, now?: Date) => Promise<{ error?: string }>;
  approveParticipant: (id: string) => Promise<{ error?: string }>;
  declineInvitation: (id: string) => void;
  toggleSavedProfile: (id: string) => void;
  toggleFollow: (id: string) => void;
  toggleBookmark: (id: string) => void;
  sendMessage: (activityId: string, body: string, now?: Date) => Promise<{ error?: string }>;
  markAllRead: (now?: Date) => void;
  cancelActivity: (id: string) => Promise<{ error?: string }>;
  updateProfile: (patch: Pick<Profile, "display_name" | "bio" | "general_area" | "sports">) => Promise<void>;
  report: (input: Omit<Report, "id" | "reporter_id" | "created_at">) => Promise<void>;
  blockUser: (id: string) => Promise<void>;
  unblockUser: (id: string) => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

const LIVE = isSupabaseConfigured();

export function StoreProvider({ children }: { children: ReactNode }) {
  const { ready, session } = useAuth();
  const userId = LIVE ? session?.user.id ?? null : CURRENT_USER_ID;
  const repoRef = useRef<MemoryRepository | null>(null);
  const [state, setState] = useState<AppState>(() => (LIVE ? emptyState() : emptyState()));
  const [mockReady, setMockReady] = useState(false);
  const [loading, setLoading] = useState(LIVE);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const toast = (text: string) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, text }]);
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 3200);
  };

  async function reload() {
    if (!LIVE || !supabase || !userIdRef.current) return;
    const next = await loadLiveState(supabase, userIdRef.current);
    setState(next);
  }

  useEffect(() => {
    if (import.meta.env.VITE_SUPABASE_URL) return;
    let cancel = false;
    import("./memoryRepository").then(({ MemoryRepository }) => {
      if (cancel) return;
      const repo = new MemoryRepository();
      repoRef.current = repo;
      setState(repo.getState());
      setMockReady(true);
    });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!LIVE || !client) return;
    if (!ready) return;
    if (!userId) {
      setState(emptyState());
      setLoading(false);
      return;
    }
    let cancel = false;
    setLoading(true);
    loadLiveState(client, userId)
      .then((next) => {
        if (cancel) return;
        setState(next);
        setLoadError(null);
        setLoading(false);
      })
      .catch((error: Error) => {
        if (cancel) return;
        setLoadError(error.message);
        setLoading(false);
      });
    const channel = client
      .channel(`live-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        loadLiveState(client, userId).then((next) => { if (!cancel) setState(next); }).catch(() => undefined);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "participants" }, () => {
        loadLiveState(client, userId).then((next) => { if (!cancel) setState(next); }).catch(() => undefined);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, () => {
        loadLiveState(client, userId).then((next) => { if (!cancel) setState(next); }).catch(() => undefined);
      })
      .subscribe();
    return () => {
      cancel = true;
      client.removeChannel(channel);
    };
  }, [ready, userId]);

  const api = useMemo<StoreValue>(() => {
    const client = supabase;
    const syncMock = () => {
      if (repoRef.current) setState(repoRef.current.getState());
    };
    return {
      state,
      live: LIVE,
      loading: LIVE ? loading : !mockReady,
      loadError,
      currentUserId: userId,
      toasts,
      toast,
      refresh: reload,
      reset: () => {
        if (LIVE) return;
        repoRef.current?.reset();
        syncMock();
        toast("הנתונים אופסו");
      },
      saveDraft: (draft) => {
        if (LIVE) {
          const drafts = readDrafts().some((item) => item.id === draft.id)
            ? readDrafts().map((item) => (item.id === draft.id ? draft : item))
            : [...readDrafts(), draft];
          writeDrafts(drafts);
          setState((current) => ({ ...current, drafts }));
          return;
        }
        repoRef.current?.saveDraft(draft);
        syncMock();
      },
      discardDraft: (id) => {
        if (LIVE) {
          const drafts = readDrafts().filter((item) => item.id !== id);
          writeDrafts(drafts);
          setState((current) => ({ ...current, drafts }));
          return;
        }
        repoRef.current?.discardDraft(id);
        syncMock();
      },
      publish: async (draft, key, now) => {
        if (LIVE && client && userId) {
          const result = await publishLive(client, userId, draft, key);
          if (!result.error) await reload();
          return result;
        }
        const result = repoRef.current?.publish(draft, key, now) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      join: async (activityId, message) => {
        if (LIVE && client) {
          const { data, error } = await client.rpc("join_activity", { p_activity: activityId, p_message: message ?? null });
          if (error) return { error: explainError(error.message) };
          await reload();
          return { status: String(data) };
        }
        const result = repoRef.current?.join(activityId, message) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      cancelParticipation: async (activityId) => {
        if (LIVE && client && userId) {
          const row = state.participations.find((item) => item.activity_id === activityId && item.user_id === userId);
          if (!row) return { error: "אין השתתפות פעילה לבטל" };
          const { error } = await client.from("participants").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", row.id);
          if (error) return { error: explainError(error.message) };
          await reload();
          return {};
        }
        const result = repoRef.current?.cancelParticipation(activityId) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      acceptInvitation: async (id) => {
        if (LIVE) return { error: "אין הזמנות אישיות בשרת. אישור בקשות נעשה ממסך הבקשות." };
        const result = repoRef.current?.acceptInvitation(id) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      approveParticipant: async (id) => {
        if (!LIVE || !client) return {};
        const { error } = await client.rpc("approve_participant", { p_participant: id });
        if (error) return { error: explainError(error.message) };
        await reload();
        return {};
      },
      declineInvitation: (id) => {
        if (LIVE) return;
        repoRef.current?.declineInvitation(id);
        syncMock();
      },
      toggleSavedProfile: (id) => {
        if (LIVE) {
          setState((current) => ({
            ...current,
            savedProfileIds: current.savedProfileIds.includes(id)
              ? current.savedProfileIds.filter((item) => item !== id)
              : [...current.savedProfileIds, id],
          }));
          return;
        }
        repoRef.current?.toggleSavedProfile(id);
        syncMock();
      },
      toggleFollow: (id) => {
        if (LIVE) {
          setState((current) => ({
            ...current,
            followedPublisherIds: current.followedPublisherIds.includes(id)
              ? current.followedPublisherIds.filter((item) => item !== id)
              : [...current.followedPublisherIds, id],
          }));
          return;
        }
        repoRef.current?.toggleFollow(id);
        syncMock();
      },
      toggleBookmark: (id) => {
        if (LIVE) {
          setState((current) => ({
            ...current,
            savedActivityIds: current.savedActivityIds.includes(id)
              ? current.savedActivityIds.filter((item) => item !== id)
              : [...current.savedActivityIds, id],
          }));
          return;
        }
        repoRef.current?.toggleBookmark(id);
        syncMock();
      },
      sendMessage: async (activityId, body) => {
        const text = body.trim();
        if (!text) return { error: "אי אפשר לשלוח הודעה ריקה" };
        if (LIVE && client && userId) {
          const { error } = await client.from("messages").insert({
            id: `m-${crypto.randomUUID()}`,
            activity_id: activityId,
            sender_id: userId,
            body: text,
          });
          if (error) return { error: explainError(error.message) };
          await reload();
          return {};
        }
        const result = repoRef.current?.sendMessage(activityId, body) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      markAllRead: () => {
        if (LIVE) return;
        repoRef.current?.markAllRead();
        syncMock();
      },
      cancelActivity: async (id) => {
        if (LIVE && client) {
          const { error } = await client.from("activities").update({ status: "cancelled" }).eq("id", id);
          if (error) return { error: explainError(error.message) };
          await reload();
          return {};
        }
        const result = repoRef.current?.cancelActivity(id) ?? { error: "אין מאגר" };
        syncMock();
        return result;
      },
      updateProfile: async (patch) => {
        if (LIVE && client && userId) {
          const { error } = await client
            .from("profiles")
            .update({ display_name: patch.display_name, bio: patch.bio, general_area: patch.general_area })
            .eq("user_id", userId);
          if (error) {
            toast(explainError(error.message));
            return;
          }
          await client.from("user_sports").delete().eq("user_id", userId);
          if (patch.sports.length) {
            await client.from("user_sports").insert(patch.sports.map((sport) => ({ user_id: userId, sport_id: sport.sport_id, level: sport.level })));
          }
          await reload();
          return;
        }
        repoRef.current?.updateProfile(patch);
        syncMock();
      },
      report: async (input) => {
        if (LIVE && client && userId) {
          const { error } = await client.from("reports").insert({
            reporter_id: userId,
            subject_type: input.subject_type,
            subject_id: input.subject_id,
            reason: input.reason,
            details: input.details,
          });
          toast(error ? explainError(error.message) : "הדיווח נשמר");
          return;
        }
        repoRef.current?.report(input);
        syncMock();
        toast("הדיווח נשמר בהדגמה");
      },
      blockUser: async (id) => {
        if (LIVE && client && userId) {
          const { error } = await client.from("blocks").insert({ blocker_id: userId, blocked_id: id });
          if (error) {
            toast(explainError(error.message));
            return;
          }
          await reload();
          toast("המשתמש נחסם");
          return;
        }
        repoRef.current?.blockUser(id);
        syncMock();
        toast("המשתמש נחסם בהדגמה");
      },
      unblockUser: async (id) => {
        if (LIVE && client && userId) {
          await client.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", id);
          await reload();
          return;
        }
        repoRef.current?.unblockUser(id);
        syncMock();
      },
    };
    // reload closes over the latest user id via ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, toasts, loading, loadError, mockReady, userId]);

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore מחוץ לספק");
  return ctx;
}

export function useMe() {
  const { state, currentUserId } = useStore();
  const id = currentUserId ?? CURRENT_USER_ID;
  const me = state.profiles.find((profile) => profile.user_id === id);
  if (!me) throw new Error("missing current profile");
  return me;
}

export type { SupabaseClient };
