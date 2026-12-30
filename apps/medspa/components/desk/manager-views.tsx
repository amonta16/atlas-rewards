"use client";
/**
 * Manager tools inside the desk (managers + Atlas admins only):
 *   Rewards  · create / edit / switch off / delete (upsert_reward, delete_reward)
 *   Team     · front desk + managers (list_team_members, create-account, remove)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CreatedStaff, DeskApi, NewStaff, RewardRow, TeamRow } from "@/lib/desk-api";
import { priceLabel } from "@/lib/plans";
import { rewardPrice } from "@/lib/reward-state";
import { Card, Empty, Modal } from "./ui";
import { IcBag, IcGift, IcSpark, IcUser } from "../icons";

const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const rel = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return m < 1 ? "just now" : `${m} min ago`;
  const h = Math.round(m / 60); return h < 24 ? `${h} hr ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
const shadow = "shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]";

/* ───────────────────────── Rewards ───────────────────────── */

const blankReward = (n: number): RewardRow => ({ id: null, name: "", description: "", point_cost: 100, image_url: null, is_active: true, show_in_store: true, reward_type: "discount", sort_order: n, category: null, terms: "" });

/** CP-336: just what the reward editor needs from the menu. */
type MenuItem = { id: string; name: string; price_cents?: number | null };

export function RewardsView({ api, say, treatments = [] }: { api: DeskApi; say: (t: string) => void; treatments?: MenuItem[] }) {
  const [rows, setRows] = useState<RewardRow[] | null>(null);
  const [edit, setEdit] = useState<RewardRow | null>(null);
  const load = useCallback(() => { api.rewardsList().then(setRows).catch(() => setRows([])); }, [api]);
  useEffect(() => { load(); }, [load]);
  const toggle = async (r: RewardRow) => { try { await api.saveReward({ ...r, is_active: !r.is_active }); say(r.is_active ? `${r.name} switched off` : `${r.name} is live`); load(); } catch (e) { say((e as Error).message); } };
  if (!rows) return <div className="h-60 animate-pulse rounded-[24px] bg-white/70" />;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14.5px] text-sub">What patients can spend points on. Shown in the app&apos;s Rewards tab and at the desk.</p>
        <button type="button" onClick={() => setEdit(blankReward(rows.length))} className="h-11 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-white">Add reward</button>
      </div>
      {rows.length === 0 ? <Empty text="No rewards yet. Add your first one: patients see it in the app right away." /> : (
        <div data-glide-list className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <div key={r.id ?? r.name} className={`overflow-hidden rounded-[22px] bg-white ${shadow} ${r.is_active ? "" : "opacity-60"}`}>
              <div className="aspect-[16/9] bg-page">
                {r.image_url
                  ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={r.image_url} alt="" className="h-full w-full object-cover" />
                  : <div className="grid h-full place-items-center text-faint"><IcGift className="h-8 w-8" /></div>}
              </div>
              <div className="p-4">
                <p className="line-clamp-1 text-[15.5px] font-semibold">{r.name}</p>
                <p className="text-[13.5px] text-sub">{r.point_cost.toLocaleString("en-US")} pts{r.show_in_store ? "" : " · desk only"}{r.expires_after_days ? ` · expires after ${r.expires_after_days} ${r.expires_after_days === 1 ? "day" : "days"}` : ""}</p>
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" onClick={() => setEdit({ ...r })} className="h-9 flex-1 rounded-full bg-page text-[13.5px] font-semibold">Edit</button>
                  <button type="button" role="switch" aria-checked={r.is_active} aria-label="Live in the app" onClick={() => toggle(r)} className={`relative h-7 w-12 rounded-full transition ${r.is_active ? "bg-brand" : "bg-line"}`}>
                    <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${r.is_active ? "left-[1.4rem]" : "left-0.5"}`} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <RewardModal api={api} treatments={treatments} r={edit} onClose={() => setEdit(null)} onSaved={(msg) => { setEdit(null); say(msg); load(); }} />}
    </div>
  );
}

function RewardModal({ api, treatments, r: init, onClose, onSaved }: { api: DeskApi; treatments: MenuItem[]; r: RewardRow; onClose: () => void; onSaved: (msg: string) => void }) {
  const [r, setR] = useState(init);
  const [busy, setBusy] = useState<"save" | "photo" | "delete" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<RewardRow>) => setR((x) => ({ ...x, ...p }));
  // CP-336: money off a treatment (shows the reduced price) and how long the reward stays open.
  const [off, setOff] = useState(init.treatment_discount_value ? String(init.treatment_discount_type === "percent" ? init.treatment_discount_value : init.treatment_discount_value / 100) : "");
  const setDiscount = (v: string, type: "percent" | "flat_cents") => {
    const n = parseFloat(v.replace(/[^0-9.]/g, "")) || 0;
    setOff(v); set({ treatment_discount_type: type, treatment_discount_value: Math.round(type === "percent" ? n : n * 100) || null });
  };
  const price = rewardPrice(r, treatments.map((t) => ({ id: t.id, price_cents: t.price_cents ?? null })));
  const expires = r.expires_after_days != null;
  async function save() {
    if (expires && !(r.expires_after_days! >= 1 && r.expires_after_days! <= 365)) { setErr("Pick between 1 and 365 days, or switch the expiry off."); return; }
    if (r.treatment_id && (!r.treatment_discount_value || (r.treatment_discount_type === "percent" && r.treatment_discount_value > 100))) { setErr("Add how much comes off the treatment, or choose no treatment."); return; }
    if (!r.name.trim() || r.point_cost <= 0) { setErr("Give it a name and a points cost."); return; }
    setBusy("save"); setErr(null);
    try { await api.saveReward(r); onSaved(init.id ? `${r.name} saved` : `${r.name} added`); } catch (e) { setErr((e as Error).message); setBusy(null); }
  }
  async function photo(f: File) {
    setBusy("photo"); setErr(null);
    try { set({ image_url: await api.uploadImage(f) }); } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }
  async function del() {
    if (!init.id || !confirm(`Delete ${init.name}? Patients who already redeemed it keep their voucher.`)) return;
    setBusy("delete");
    try { await api.deleteReward(init.id); onSaved(`${init.name} deleted`); } catch (e) { setErr((e as Error).message); setBusy(null); }
  }
  return (
    <Modal title={init.id ? "Edit reward" : "New reward"} onClose={onClose}>
      <button type="button" onClick={() => file.current?.click()} className="relative block aspect-[16/9] w-full overflow-hidden rounded-[18px] bg-page">
        {r.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={r.image_url} alt="" className="h-full w-full object-cover" />
          : <span className="grid h-full place-items-center text-[14px] text-sub">{busy === "photo" ? "Uploading…" : "Add a photo"}</span>}
        {r.image_url && <span className="absolute bottom-2 right-2 rounded-full bg-white/90 px-3 py-1 text-[12.5px] font-semibold">{busy === "photo" ? "Uploading…" : "Change"}</span>}
      </button>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) photo(f); e.target.value = ""; }} />
      <input className="field mt-4" placeholder="Name, e.g. $25 off any treatment" value={r.name} onChange={(e) => set({ name: e.target.value })} />
      <label className="mt-3 flex h-[52px] items-center gap-2 rounded-[16px] bg-white px-4 ring-1 ring-line">
        <input inputMode="numeric" className="h-full w-full bg-transparent text-[16px] outline-none" value={r.point_cost ? String(r.point_cost) : ""} onChange={(e) => set({ point_cost: parseInt(e.target.value.replace(/\D/g, "") || "0", 10) })} placeholder="Points" aria-label="Points cost" />
        <span className="text-[14px] text-faint">points</span>
      </label>
      <textarea className="field mt-3 h-20 resize-none py-3" placeholder="Description (optional)" value={r.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
      <textarea className="field mt-3 h-16 resize-none py-3" placeholder="Fine print (optional)" value={r.terms ?? ""} onChange={(e) => set({ terms: e.target.value })} />
      {treatments.length > 0 && (
        <div className="mt-3 rounded-[16px] bg-page px-4 py-3">
          <label className="block text-[14px]"><b className="block">Money off a treatment</b><span className="text-sub">Optional. Patients see the price drop.</span>
            <select className="field mt-2" value={r.treatment_id ?? ""} onChange={(e) => set(e.target.value ? { treatment_id: e.target.value, treatment_discount_type: r.treatment_discount_type ?? "percent" } : { treatment_id: null, treatment_discount_type: null, treatment_discount_value: null })}>
              <option value="">No treatment</option>
              {r.treatment_id && !treatments.some((t) => t.id === r.treatment_id) && <option value={r.treatment_id}>A treatment no longer on the menu</option>}
              {treatments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {r.treatment_id && (
            <div className="mt-2 flex items-center gap-2">
              <input className="field min-w-0 flex-1" inputMode="decimal" aria-label="Discount amount" placeholder="50" value={off} onChange={(e) => setDiscount(e.target.value, r.treatment_discount_type ?? "percent")} />
              {(["percent", "flat_cents"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={(r.treatment_discount_type ?? "percent") === t} onClick={() => setDiscount(off, t)}
                  className={`h-11 shrink-0 rounded-full px-4 text-[13.5px] font-semibold ${(r.treatment_discount_type ?? "percent") === t ? "bg-ink text-white" : "bg-white text-sub"}`}>{t === "percent" ? "% off" : "$ off"}</button>
              ))}
            </div>
          )}
          {price && <p className="mt-2 text-[13.5px]"><b>{priceLabel(price.now) || "$0"}</b> <s className="text-faint">{priceLabel(price.was)}</s></p>}
        </div>
      )}
      <div className="mt-3 rounded-[16px] bg-page px-4 py-3 text-[14px]">
        <label className="flex items-center justify-between gap-3">
          <span><b className="block">Expires after it&apos;s unlocked</b><span className="text-sub">Off = it stays open as long as they have the points</span></span>
          <input type="checkbox" checked={expires} onChange={(e) => set({ expires_after_days: e.target.checked ? 7 : null })} className="h-5 w-5 shrink-0 accent-[rgb(var(--p-rgb))]" />
        </label>
        {expires && <>
          <label className="mt-2.5 flex items-center gap-2.5">
            <input className="field w-24 text-center" inputMode="numeric" aria-label="Days until it expires" value={r.expires_after_days || ""} onChange={(e) => set({ expires_after_days: parseInt(e.target.value.replace(/\D/g, "") || "0", 10) })} />
            <span>days to redeem it</span>
          </label>
          <p className="mt-2 text-[12.5px] leading-snug text-sub">Patients never lose points when it expires. It unlocks again the next time they earn points. Patients who can already afford it get the full time, starting when you switch this on.</p>
        </>}
      </div>
      <label className="mt-3 flex items-center justify-between rounded-[16px] bg-page px-4 py-3 text-[14px]">
        <span><b className="block">Show in the app</b><span className="text-sub">Off = staff can still give it at the desk</span></span>
        <input type="checkbox" checked={r.show_in_store} onChange={(e) => set({ show_in_store: e.target.checked })} className="h-5 w-5 accent-[rgb(var(--p-rgb))]" />
      </label>
      {err && <p className="mt-3 text-[13.5px] text-red-600">{err}</p>}
      <button type="button" className="btn-ink mt-5" disabled={busy !== null} onClick={save}>{busy === "save" ? "Saving…" : init.id ? "Save reward" : "Add reward"}</button>
      {init.id && <button type="button" disabled={busy !== null} onClick={del} className="mt-3 w-full text-center text-[14px] font-medium text-red-600">{busy === "delete" ? "Deleting…" : "Delete reward"}</button>}
    </Modal>
  );
}

/* ───────────────────────── Team ───────────────────────── */

const ROLE: Record<string, string> = { business_manager: "Manager", business_staff: "Front desk" };

export function TeamView({ api, say, deskUrl }: { api: DeskApi; say: (t: string) => void; deskUrl: string }) {
  const [rows, setRows] = useState<TeamRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<CreatedStaff | null>(null);
  const load = useCallback(() => { api.team().then(setRows).catch(() => setRows([])); }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <div className="h-48 animate-pulse rounded-[24px] bg-white/70" />;
  const active = rows.filter((r) => r.kind === "member" || r.status === "active");
  const pending = rows.filter((r) => r.kind === "invitation" && r.status === "pending");
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14.5px] text-sub">People who can sign in to this desk. Front desk staff can check patients in; managers also see Overview, Rewards and Team.</p>
        <button type="button" onClick={() => setAdding(true)} className="h-11 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-white">Add staff</button>
      </div>
      <ul data-glide-list className={`overflow-hidden rounded-[24px] bg-white ${shadow}`}>
        {active.map((r) => (
          <li key={`${r.user_id}-${r.role}`} className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 last:border-0">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-page text-[14px] font-semibold">{(r.full_name || r.email).slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15.5px] font-semibold">{r.full_name || r.email}</span><span className="block truncate text-[13px] text-sub">{r.email}</span></span>
            <span className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${r.role === "business_manager" ? "bg-tint text-brand" : "bg-page text-sub"}`}>{ROLE[r.role] ?? r.role}</span>
            {r.user_id && <button type="button" onClick={async () => { if (!confirm(`Remove ${r.full_name || r.email} from the team?`)) return; try { await api.removeStaff(r); say(`${r.full_name || r.email} removed`); load(); } catch (e) { say((e as Error).message); } }}
              className="h-9 rounded-full bg-page px-4 text-[13.5px] font-semibold">Remove</button>}
          </li>
        ))}
        {pending.map((r) => (
          <li key={r.token ?? r.email} className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 last:border-0">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-50 text-[14px] font-semibold text-amber-800">?</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15.5px] font-semibold">{r.email}</span><span className="block text-[13px] text-sub">Invited, hasn&apos;t signed in yet</span></span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-[12.5px] font-semibold text-amber-800">{ROLE[r.role] ?? r.role} · pending</span>
            {r.token && <button type="button" onClick={async () => { try { await api.revokeInvite(r); say("Invitation revoked"); load(); } catch (e) { say((e as Error).message); } }} className="h-9 rounded-full bg-page px-4 text-[13.5px] font-semibold">Revoke</button>}
          </li>
        ))}
        {active.length + pending.length === 0 && <li className="px-5 py-8 text-center text-[14.5px] text-sub">No staff yet.</li>}
      </ul>
      {adding && <AddStaffModal api={api} onClose={() => setAdding(false)} onCreated={(c) => { setAdding(false); setCreated(c); load(); }} />}
      {created && (
        <Modal title="Staff account ready" onClose={() => setCreated(null)}>
          <p className="text-[14.5px] text-sub">Send them these details. They can change the password after signing in.</p>
          <div className="mt-4 space-y-2 rounded-[18px] bg-page p-4 text-[14.5px]">
            <p><span className="text-sub">Desk link:</span> <b className="break-all">{deskUrl}</b></p>
            <p><span className="text-sub">Email:</span> <b>{created.email}</b></p>
            {created.password ? <p><span className="text-sub">Password:</span> <b className="font-mono">{created.password}</b></p> : <p className="text-sub">They already had an account: same password as before.</p>}
          </div>
          <button type="button" className="btn-ink mt-5" onClick={() => { navigator.clipboard?.writeText(`${deskUrl}\nEmail: ${created.email}${created.password ? `\nPassword: ${created.password}` : ""}`).catch(() => {}); setCreated(null); say("Copied"); }}>Copy and close</button>
        </Modal>
      )}
    </div>
  );
}

function AddStaffModal({ api, onClose, onCreated }: { api: DeskApi; onClose: () => void; onCreated: (c: CreatedStaff) => void }) {
  const [n, setN] = useState<NewStaff>({ email: "", full_name: "", role: "business_staff", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    if (!n.email.includes("@")) { setErr("Enter their email."); return; }
    if (n.password && n.password.length < 8) { setErr("Passwords need at least 8 characters (or leave it blank and we'll make one)."); return; }
    setBusy(true); setErr(null);
    try { onCreated(await api.addStaff(n)); } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal title="Add staff" onClose={onClose}>
      <input className="field" placeholder="Full name" value={n.full_name} onChange={(e) => setN({ ...n, full_name: e.target.value })} />
      <input className="field mt-3" type="email" placeholder="Email" value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["business_staff", "business_manager"] as const).map((r) => (
          <button key={r} type="button" onClick={() => setN({ ...n, role: r })} className={`rounded-[16px] p-3 text-left ${n.role === r ? "bg-ink text-white" : "bg-page"}`}>
            <b className="block text-[14.5px]">{ROLE[r]}</b><span className={`text-[12.5px] ${n.role === r ? "text-white/70" : "text-sub"}`}>{r === "business_staff" ? "Check-in, rewards, orders" : "Everything, incl. team"}</span>
          </button>
        ))}
      </div>
      <input className="field mt-3" placeholder="Password (optional, 8+ characters)" value={n.password} onChange={(e) => setN({ ...n, password: e.target.value })} />
      {err && <p className="mt-3 text-[13.5px] text-red-600">{err}</p>}
      <button type="button" className="btn-ink mt-5" disabled={busy} onClick={go}>{busy ? "Creating…" : "Create account"}</button>
    </Modal>
  );
}
