"use client";
/**
 * CP-326 · Atlas's own section: Who's due · Offers · Content. In the desk (?view=atlas) and in the
 * Atlas Team app (a clinic's Atlas tab). lib/atlas.ts works the suggestions out from this clinic's
 * rows; the actions are the desk's existing ones (a text from the staff member's phone, the offer
 * editor, the automated offers screen, the content pool). Nothing is sent, saved or posted here
 * without a person's tap.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DeskApi, DeskOffer } from "@/lib/desk-api";
import { demoPoolApi, livePoolApi } from "@/lib/content-pool";
import { buildContent, buildOffers, buildWho, contentLine, offerLine, offerTitle, PERKS, smsHref, type AtlasClinic, type AtlasData, type ContentIdea, type OfferIdea, type WhoRow } from "@/lib/atlas";
import { DEFAULT_BRAND, LOOKS, PILLARS, STAGES, stageFrom, TONES, type Brand } from "@/lib/atlas-brand";
import { loadBrand } from "@/lib/brand-api";
import { IcCheck, IcClose, IcFilm, IcNext } from "../icons";
import { BrandKit } from "../atlas/brand-kit";
import { AtlasSays } from "../atlas/says";
import { FORMAT_NOTE, PostMaker } from "../atlas/post-maker";
import { ContentView } from "./content-view";
import { OfferModal } from "./marketing-views";

export type AtlasPlace = { to: "patient"; row: WhoRow } | { to: "gifts" | "treatments" | "checkin" | "due" };
type Tab = "who" | "offers" | "content";

const card = "rounded-[20px] bg-white shadow-[0_10px_30px_-24px_rgba(23,27,38,.45)]";
const pill = "h-9 rounded-full px-4 text-[13px] font-semibold";
const initials = (n: string | null) => (n ?? "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const TONE = { overdue: "bg-red-50 text-red-700", soon: "bg-amber-50 text-amber-800", quiet: "bg-page text-sub" } as const;

/** "Not now" hides an idea on this device; idea ids carry the week or the date, so it comes back when it's news again. */
function useHidden(slug: string) {
  const key = `atlas.hidden.${slug}`;
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { try { setIds(JSON.parse(localStorage.getItem(key) || "[]") as string[]); } catch { /* storage unavailable */ } }, [key]);
  const hide = (id: string) => setIds((l) => { const next = [...l.filter((x) => x !== id), id].slice(-60); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* fine */ } return next; });
  return { ids, hide };
}

export function AtlasView({ api, clinic, isManager, contentPool, startOn, rollTreatments, inTeamApp = false, imported = false, preview = false, say, onGo }: {
  api: DeskApi;
  clinic: AtlasClinic & { id: string; slug: string; primary: string; demo: boolean; iconUrl?: string | null };
  isManager: boolean; contentPool: boolean;
  /** Open straight on the camera roll (old ?view=content and ?tab=content links). */
  startOn?: "roll";
  rollTreatments?: { id: string; name: string }[]; inTeamApp?: boolean;
  /** A preview desk showing the owner's own patient file: sample numbers stay out of it. */
  imported?: boolean;
  /** An instant app preview: the brand kit stays in this tab. */
  preview?: boolean;
  say: (t: string) => void; onGo: (p: AtlasPlace) => void;
}) {
  const localKit = clinic.demo || preview;
  const [tab, setTab] = useState<Tab>(startOn === "roll" ? "content" : "who");
  // CP-329: the camera roll lives here, next to the post ideas that use it.
  const [part, setPart] = useState<"ideas" | "roll">(startOn === "roll" && contentPool ? "roll" : "ideas");
  const [data, setData] = useState<AtlasData | null>(null);
  const [offer, setOffer] = useState<DeskOffer | null>(null);
  const [post, setPost] = useState<ContentIdea | null>(null);
  // CP-330: the brand kit shapes the week's mix, the words and the look.
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);
  const [kitOpen, setKitOpen] = useState(false);
  useEffect(() => { let on = true; loadBrand(clinic.id, localKit).then((b) => { if (on) setBrand(b); }).catch(() => {}); return () => { on = false; }; }, [clinic.id, localKit]);
  const { ids: hidden, hide } = useHidden(clinic.slug);

  const load = useCallback(() => {
    const ok = <T,>(p: Promise<T>) => p.catch(() => null);
    return Promise.all([
      ok(api.due()), ok(api.inactivePatients(90)), ok(api.members()), ok(api.offers()),
      isManager ? ok(api.giftOffers()) : null, isManager && !imported ? ok(api.insights()) : null,
      new Promise((r) => setTimeout(r, 700)), // long enough to see him look
    ]).then(([due, quiet, members, offers, gifts, ins]) => setData({ due, quiet, patients: members ? members.length : null, offers, gifts, weekdays: ins?.data?.weekday_visits ?? null }));
  }, [api, isManager, imported]);
  useEffect(() => { setData(null); load(); }, [load]);

  const found = useMemo(() => (data ? { who: buildWho(data, clinic), offers: buildOffers(data, clinic), content: buildContent(data, clinic, Date.now(), brand) } : null), [data, clinic, brand]);
  const offerIdeas = (found?.offers.ideas ?? []).filter((i) => !hidden.includes(i.id));
  const posts = (found?.content.ideas ?? []).filter((i) => !hidden.includes(i.id));
  const line = !found ? "" : tab === "who" ? found.who.say
    : tab === "offers" ? (offerIdeas.length ? offerLine(offerIdeas.length) : !found.offers.ideas.length ? found.offers.say : "That's everything for now. I'll speak up when something changes.")
    : part === "roll" ? "This is your team's camera roll. Real photos and clips from your clinic make the best posts."
    : posts.length ? contentLine(posts.length) : "That's this week done. I'll have new ideas on Monday.";
  const nothing = tab === "who" && !!found && !found.who.due.length && !found.who.quiet.length && !found.who.gap && data?.due !== null;

  const TABS: { id: Tab; label: string; n: number }[] = [
    { id: "who", label: "Who's due", n: found?.who.due.length ?? 0 },
    // Offers are a manager's call, the same as in App Builder.
    ...(isManager ? [{ id: "offers" as Tab, label: "Offers", n: offerIdeas.length }] : []),
    { id: "content", label: "Content", n: posts.length },
  ];

  return (
    <>
    <div className="space-y-4 pb-10">
      <AtlasSays text={line} busy={!found} rest={nothing ? "sleepy" : "idle"} size={92} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Atlas" className="no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-[12px] bg-[#ECEEEF] p-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`flex h-9 shrink-0 items-center gap-1.5 rounded-[9px] px-3.5 text-[13.5px] font-medium ${tab === t.id ? "bg-white text-ink shadow-card" : "text-sub"}`}>
              {t.label}{t.n > 0 && <span className={`min-w-[18px] rounded-full px-1.5 text-center text-[11px] font-bold ${tab === t.id ? "bg-brand text-white" : "bg-white text-sub"}`}>{t.n}</span>}
            </button>
          ))}
        </div>
        {clinic.demo && !imported && <span className="text-[12.5px] text-faint">Sample patients and numbers</span>}
      </div>

      {!found ? <div className="h-48 animate-pulse rounded-[20px] bg-white/70" /> : tab === "who" ? (
        <>
          {found.who.gap && (
            <div className={`${card} p-5`}>
              <h2 className="text-[16px] font-semibold">{found.who.gap.title}</h2>
              <p className="mt-1 max-w-[56ch] text-[14px] text-sub">{found.who.gap.body}</p>
              <GapAction action={found.who.gap.action} isManager={isManager} slug={clinic.slug} say={say} onGo={onGo} />
            </div>
          )}
          <People title="Due now or this week" rows={found.who.due} onGo={onGo} say={say} />
          <People title="Gone quiet" rows={found.who.quiet} onGo={onGo} say={say} />
          {(found.who.due.length > 0 || !found.who.gap) && data?.due !== null && <button type="button" onClick={() => onGo({ to: "due" })} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand">See everyone in Patients due <IcNext className="h-3 w-3" strokeWidth={2.4} /></button>}
          {data?.due === null && <button type="button" onClick={() => { setData(null); load(); }} className={`${pill} bg-ink text-white`}>Try again</button>}
        </>
      ) : tab === "offers" ? (
        <>
          {!clinic.offersOn && <p className="rounded-[14px] bg-amber-50 px-4 py-3 text-[13px] text-amber-800">Offers are switched off for this clinic, so patients won&apos;t see them yet. Ask your Atlas contact to turn them on.</p>}
          <ul className="grid gap-3.5 md:grid-cols-2">
            {offerIdeas.map((i) => <OfferCard key={i.id} idea={i} onHide={() => hide(i.id)} onDraft={setOffer} onGift={() => onGo({ to: "gifts" })} />)}
          </ul>
        </>
      ) : (
        <>
        {contentPool && (
          <div role="tablist" aria-label="Content" className="flex gap-5 border-b border-line px-1">
            {([["ideas", "Post ideas"], ["roll", "Camera roll"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={part === id} onClick={() => setPart(id)} className={`-mb-px flex h-11 items-center gap-2 border-b-2 text-[14.5px] font-semibold ${part === id ? "border-brand text-ink" : "border-transparent text-sub"}`}>
                {label}{id === "roll" && <span className="rounded-full bg-[#F3D48C] px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.06em] text-[#6B4A00]">Building</span>}
              </button>
            ))}
          </div>
        )}
        {part === "roll" && contentPool ? <ContentView clinicId={clinic.id} demo={clinic.demo} isManager={isManager} treatments={rollTreatments ?? clinic.treatments} say={say} inTeamApp={inTeamApp} /> : (
        <>
        <div className={`${card} flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3`}>
          <span aria-hidden className="h-8 w-8 shrink-0 rounded-[10px] ring-1 ring-black/5" style={{ background: brand.color ?? clinic.primary }} />
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug"><b className="font-semibold">Your brand</b> <span className="text-sub">{TONES[brand.tone].label} words, {LOOKS[brand.look].toLowerCase()} look. Mixed for a clinic that&apos;s {STAGES[brand.stage ?? stageFrom(data?.patients ?? null)].toLowerCase()}.</span></p>
          {isManager && <button type="button" onClick={() => setKitOpen(true)} className={`${pill} bg-page`}>Edit</button>}
        </div>
        <ul className="grid gap-3.5 md:grid-cols-2">
          {posts.map((i) => (
            <li key={i.id} className={`${card} flex flex-col p-5`}>
              <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 rounded-full bg-tint px-2.5 py-1 text-[12px] font-semibold text-brand"><IcFilm className="h-3.5 w-3.5" />{FORMAT_NOTE[i.format]}</span><span className="text-[12.5px] text-sub">{i.day} · {PILLARS[i.pillar]}</span></div>
              <h2 className="mt-3 text-[16px] font-semibold leading-snug">{i.title}</h2>
              <p className="mt-1 text-[13.5px] text-sub">{i.why}</p>
              <div className="mt-3 rounded-[12px] bg-page px-3.5 py-2.5"><p className="line-clamp-3 text-[13.5px] leading-snug">{i.captions[0]}</p></div>
              <div className="mt-auto flex gap-2 pt-4">
                <button type="button" onClick={() => setPost(i)} className={`${pill} bg-ink text-white`}>Make the post</button>
                <button type="button" onClick={() => { hide(i.id); say("Nice. That one's off the list"); }} className={`${pill} flex items-center gap-1.5 bg-page`}><IcCheck className="h-3.5 w-3.5" strokeWidth={2.2} />Posted</button>
                <Hide onClick={() => hide(i.id)} label={i.title} />
              </div>
            </li>
          ))}
        </ul>
        </>
        )}
        </>
      )}
    </div>

      {offer && <OfferModal api={api} init={offer} onClose={() => setOffer(null)} onSaved={(msg) => { setOffer(null); say(msg); load(); }} />}
      {kitOpen && <BrandKit clinic={clinic} local={localKit} brand={brand} guess={stageFrom(data?.patients ?? null)} onClose={() => setKitOpen(false)} onSaved={(b) => { setBrand(b); setKitOpen(false); say("Brand saved"); }} />}
      {post && (
        <PostMaker idea={post} clinic={clinic} brand={brand} pool={contentPool} canAskTeam={contentPool && isManager} say={say} onClose={() => setPost(null)}
          onAskTeam={async () => { await (clinic.demo ? demoPoolApi() : livePoolApi(clinic.id)).addRequest(post.request); }} />
      )}
    </>
  );
}

function Hide({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" onClick={onClick} aria-label={`Not now: ${label}`} title="Not now" className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint hover:bg-page hover:text-ink"><IcClose className="h-4 w-4" /></button>;
}

function GapAction({ action, isManager, slug, say, onGo }: { action?: "share" | "recall" | "checkin"; isManager: boolean; slug: string; say: (t: string) => void; onGo: (p: AtlasPlace) => void }) {
  if (action === "share") return (
    <button type="button" className={`${pill} mt-4 bg-ink text-white`} onClick={async () => { const url = `${window.location.origin}/${slug}`; try { await navigator.clipboard.writeText(url); say("Link to your app copied"); } catch { say(url); } }}>Copy the link to your app</button>
  );
  if (action === "recall") return isManager
    ? <button type="button" className={`${pill} mt-4 bg-ink text-white`} onClick={() => onGo({ to: "treatments" })}>Set &quot;due again&quot; times</button>
    : <p className="mt-3 text-[13px] font-medium">Ask your manager to set them in App Builder.</p>;
  if (action === "checkin") return <button type="button" className={`${pill} mt-4 bg-ink text-white`} onClick={() => onGo({ to: "checkin" })}>Go to Check in</button>;
  return null;
}

function People({ title, rows, onGo, say }: { title: string; rows: WhoRow[]; onGo: (p: AtlasPlace) => void; say: (t: string) => void }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-2 px-1 text-[14px] font-semibold">{title}</h2>
      <ul className={`${card} overflow-hidden`}>
        {rows.map((r) => (
          <li key={r.key} className="border-b border-line px-4 py-4 last:border-0 sm:px-5">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-page text-[13.5px] font-semibold">{initials(r.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{r.name ?? "No name"}</span>
                <span className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[r.tone]}`}>{r.reason}</span>
              </span>
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
              <p className="min-w-0 flex-1 rounded-[14px] rounded-tl-[4px] bg-page px-3.5 py-2.5 text-[13.5px] leading-snug">{r.text}</p>
              <span className="flex shrink-0 gap-2">
                {r.phone ? <a href={smsHref(r.phone, r.text)} className={`${pill} bg-ink leading-9 text-white`}>Text</a>
                  : r.email ? <a href={`mailto:${r.email}?body=${encodeURIComponent(r.text)}`} className={`${pill} bg-ink leading-9 text-white`}>Email</a> : null}
                <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(r.text); say("Message copied"); } catch { say("Couldn't copy. Select the text and copy it."); } }} className={`${pill} bg-page`}>Copy</button>
                {r.due && <button type="button" onClick={() => onGo({ to: "patient", row: r })} className={`${pill} bg-page`}>Open</button>}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OfferCard({ idea, onHide, onDraft, onGift }: { idea: OfferIdea; onHide: () => void; onDraft: (o: DeskOffer) => void; onGift: () => void }) {
  const [perk, setPerk] = useState<string>(PERKS[0]);
  const title = idea.about ? offerTitle(perk, idea.about) : null;
  return (
    <li className={`${card} flex flex-col p-5`}>
      <h2 className="text-[16px] font-semibold leading-snug">{idea.title}</h2>
      <p className="mt-1 text-[13.5px] text-sub">{idea.why}</p>
      {title && (
        <>
          <div role="radiogroup" aria-label="What to offer" className="mt-3 flex flex-wrap gap-1.5">
            {PERKS.map((p) => <button key={p} type="button" role="radio" aria-checked={perk === p} onClick={() => setPerk(p)} className={`h-8 rounded-full px-3 text-[12.5px] font-medium ${perk === p ? "bg-brand text-white" : "bg-page text-sub"}`}>{p.replace(/ with$/, "")}</button>)}
          </div>
          <p className="mt-3 rounded-[12px] bg-page px-3.5 py-2.5 text-[14px] font-medium">{title}</p>
        </>
      )}
      <div className="mt-auto flex items-center gap-2 pt-4">
        <button type="button" onClick={() => (idea.draft ? onDraft({ ...idea.draft, title: title ?? idea.draft.title }) : onGift())} className={`${pill} bg-ink text-white`}>{idea.cta}</button>
        <Hide onClick={onHide} label={idea.title} />
      </div>
    </li>
  );
}
