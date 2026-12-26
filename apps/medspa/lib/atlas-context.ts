/** CP-326 · What Atlas needs to know about a clinic, for the Atlas Team app's pages (the desk already has it). */
import { activeTreatments, type Clinic } from "./clinic";
import type { AtlasClinic } from "./atlas";

export type AtlasTeamClinic = AtlasClinic & { id: string; slug: string; primary: string; demo: boolean; iconUrl: string | null; rewards: { id: string; name: string; point_cost: number; image_url: string | null; description: string | null }[] };

export function atlasContext(c: Clinic): AtlasTeamClinic {
  return {
    id: c.id, slug: c.slug, name: c.name, primary: c.primary, iconUrl: c.appIconUrl ?? c.logoUrl, demo: c.isExample && c.id === "example",
    offersOn: c.offersOn, pointsPerDollar: c.pointsPerDollar,
    treatments: activeTreatments(c).map((t) => ({ id: t.id, name: t.name, recall_weeks: t.recall_weeks ?? null, category: t.category ?? null, duration_minutes: t.duration_minutes || null, image_url: t.image_url ?? null })),
    providers: c.cfg.providers.filter((p) => p.is_active).map((p) => ({ id: p.id, name: p.name })),
    rewards: c.rewards.map((r) => ({ id: r.id, name: r.name, point_cost: r.point_cost, image_url: r.image_url, description: r.description })),
  };
}
