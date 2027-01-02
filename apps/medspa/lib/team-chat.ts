"use client";
/** CP-342 · The patient's conversation with the clinic's team: the live one (RPCs + realtime) and the example clinics' one. */
import { createClient } from "@atlas/core/supabase/client";
import { demoPatientRead, demoPatientSend, demoTeamSend, demoUnread, ME, readDemoChat, watchDemoChat } from "./demo-chat";

export type ChatMsg = { id: string; fromTeam: boolean; author: string | null; body: string; at: string };
export type TeamChat = {
  load(): Promise<ChatMsg[]>;
  send(body: string): Promise<void>;
  /** Marks everything up to this time as read. */
  read(seen: string): Promise<void>;
  unread(): Promise<number>;
  /** Agreeing to the AI assistant's first-use notice. */
  agree(): Promise<void>;
  /** Calls back when something may have changed: live messages, and a slow check while the screen is open in case the live link drops. */
  watch(cb: () => void): () => void;
};
type Who = { slug: string; clinicId: string; userId: string | null; name: string | null; phone: string | null; replier: string | null };

/** Database errors patients can act on are written in plain words already; anything else gets one plain line. */
const plain = (message: string | undefined) => (message && /^(Please|Messages are off|Write a|That message is|That's a lot)/.test(message) ? message : "That didn't send. Please try again.");

export function teamChat(w: Who): TeamChat {
  return w.clinicId === "example" ? demoChat(w) : liveChat(w);
}

function liveChat({ clinicId, userId }: Who): TeamChat {
  const sb = { rpc: (fn: string, args: object) => createClient().rpc(fn, args) }, p = { p_business_id: clinicId };
  return {
    async load() {
      const { data, error } = await sb.rpc("patient_chat", { ...p, p_limit: 200 });
      if (error) throw new Error("We couldn't load your messages. Please try again.");
      return ((data ?? []) as { id: string; from_team: boolean; author_name: string | null; body: string; created_at: string }[]).map((m) => ({ id: m.id, fromTeam: m.from_team, author: m.author_name, body: m.body, at: m.created_at }));
    },
    async send(body) { const { error } = await sb.rpc("patient_send", { ...p, p_body: body }); if (error) throw new Error(plain(error.message)); },
    async read(seen) { await sb.rpc("patient_mark_read", { ...p, p_seen: seen }); },
    async unread() { const { data, error } = await sb.rpc("ask_me", p); return error ? 0 : Number((data as { unread?: number } | null)?.unread ?? 0); },
    async agree() { const { error } = await sb.rpc("ask_agree", p); if (error) throw new Error("That didn't go through. Please try again."); },
    watch(cb) {
      const live = createClient();
      const ch = userId ? live.channel(`patient-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "patient_messages", filter: `user_id=eq.${userId}` }, () => cb()).subscribe() : null;
      const check = () => { if (document.visibilityState === "visible") cb(); };
      const t = setInterval(check, 20_000);
      document.addEventListener("visibilitychange", check);
      return () => { if (ch) live.removeChannel(ch); clearInterval(t); document.removeEventListener("visibilitychange", check); };
    },
  };
}

function demoChat({ slug, name, phone, replier }: Who): TeamChat {
  return {
    async load() { return (readDemoChat(slug).threads.find((t) => t.user_id === ME)?.msgs ?? []).map((m) => ({ id: m.id, fromTeam: m.from_team, author: m.author === "You" ? null : m.author, body: m.body, at: m.at })); },
    async send(body) {
      const first = !readDemoChat(slug).threads.some((t) => t.user_id === ME);
      demoPatientSend(slug, name, phone, body);
      // One sample answer, and it says it's a sample. After that the demo desk can reply.
      if (first) setTimeout(() => demoTeamSend(slug, ME, "Thanks for your message! This is a sample reply. In your clinic's app, your own team answers here.", replier ?? "The team"), 3500);
    },
    async read() { if (demoUnread(slug)) demoPatientRead(slug); },
    async unread() { return demoUnread(slug); },
    async agree() { /* example clinics never use the AI */ },
    watch: watchDemoChat,
  };
}
