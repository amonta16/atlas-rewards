"use client";
/**
 * CP-342 · Example clinics' patient messages. They live in this browser only, shared by the patient app
 * and the demo front desk, so a message sent in one shows up in the other. Nothing reaches the database.
 */
export type DemoMsg = { id: string; from_team: boolean; author: string | null; body: string; at: string };
export type DemoThread = { user_id: string; name: string; phone: string | null; points: number; visits: number; msgs: DemoMsg[]; patientRead: string | null; teamRead: string | null; waiting: string | null };
type Store = { threads: DemoThread[] };

export const ME = "demo-me";
const EVENT = "ms-demo-chat";
const key = (slug: string) => `ms_demo_chat_${slug}`;
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const seed = (): Store => ({ threads: [
  { user_id: "demo-priya", name: "Priya Shah", phone: "(805) 555-0147", points: 420, visits: 6, patientRead: ago(38), teamRead: null, waiting: ago(38),
    msgs: [{ id: "p1", from_team: false, author: null, body: "Hi! Is there parking behind the building?", at: ago(38) }] },
  { user_id: "demo-nora", name: "Nora Bennett", phone: "(805) 555-0163", points: 180, visits: 2, patientRead: ago(60 * 21), teamRead: ago(60 * 21), waiting: null,
    msgs: [{ id: "n1", from_team: false, author: null, body: "Can I bring my sister along on Friday?", at: ago(60 * 23) }, { id: "n2", from_team: true, author: null, body: "Of course. There's a seat for her in the lounge.", at: ago(60 * 21) }] },
] });

let memory: Record<string, Store> = {}; // private windows with no storage
export function readDemoChat(slug: string): Store {
  try { const s = JSON.parse(localStorage.getItem(key(slug)) ?? "null") as Store | null; if (Array.isArray(s?.threads)) return s; } catch { /* start fresh */ }
  return memory[slug] ?? seed();
}
function write(slug: string, s: Store) {
  memory[slug] = s;
  try { localStorage.setItem(key(slug), JSON.stringify(s)); } catch { /* memory keeps it */ }
  window.dispatchEvent(new Event(EVENT));
}
export function watchDemoChat(cb: () => void): () => void {
  window.addEventListener(EVENT, cb); window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}
export function clearDemoChat(slug: string) {
  delete memory[slug];
  try { localStorage.removeItem(key(slug)); } catch { /* fine */ }
}
const edit = (slug: string, user: string, f: (t: DemoThread) => void) => { const s = readDemoChat(slug), t = s.threads.find((x) => x.user_id === user); if (t) { f(t); write(slug, s); } };
const id = () => `m${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

export function demoPatientSend(slug: string, name: string | null, phone: string | null, body: string) {
  const s = readDemoChat(slug), now = new Date().toISOString();
  let t = s.threads.find((x) => x.user_id === ME);
  if (!t) { t = { user_id: ME, name: name || "You", phone, points: 240, visits: 3, msgs: [], patientRead: now, teamRead: null, waiting: null }; s.threads.unshift(t); }
  t.msgs.push({ id: id(), from_team: false, author: null, body, at: now });
  t.msgs = t.msgs.slice(-60); t.patientRead = now; t.waiting ??= now;
  write(slug, s);
}
export function demoTeamSend(slug: string, user: string, body: string, author: string) {
  edit(slug, user, (t) => { const now = new Date().toISOString(); t.msgs.push({ id: id(), from_team: true, author, body, at: now }); t.msgs = t.msgs.slice(-60); t.teamRead = now; t.waiting = null; });
}
export const demoPatientRead = (slug: string) => edit(slug, ME, (t) => { const last = t.msgs[t.msgs.length - 1]?.at; if (last && t.patientRead !== last) t.patientRead = last; });
export const demoTeamRead = (slug: string, user: string) => edit(slug, user, (t) => { t.teamRead = t.msgs[t.msgs.length - 1]?.at ?? t.teamRead; });
export const demoDone = (slug: string, user: string) => edit(slug, user, (t) => { t.waiting = null; });
export function demoUnread(slug: string): number {
  const t = readDemoChat(slug).threads.find((x) => x.user_id === ME);
  return t ? t.msgs.filter((m) => m.from_team && m.at > (t.patientRead ?? "")).length : 0;
}
