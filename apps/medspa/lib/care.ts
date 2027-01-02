/**
 * CP-342 · Reminders on Profile: what is due, soonest first, from the visits the desk logs
 * (medspa_treatment_log; patients can read their own rows). Example clinics show a sample visit.
 */
import { createClient } from "@atlas/core/supabase/server";
import { activeTreatments, treatmentById, type Clinic } from "./clinic";
import { pickReminders, type MedspaTreatment, type TreatmentLogRow } from "./medspa";
import type { Patient } from "./patient";

export type NextUp = { treatment: MedspaTreatment | null; treatmentId: string; name: string; lastVisit: string; provider: string | null; due: string | null; overdue: boolean };
const WEEK = 7 * 86_400_000;

export async function getReminders(clinic: Clinic, patient: Patient): Promise<NextUp[]> {
  if (!patient.signedIn) return [];
  let rows: TreatmentLogRow[] = [];
  if (clinic.id === "example") {
    const t = activeTreatments(clinic).find((x) => /botox/i.test(x.name) && x.recall_weeks) ?? activeTreatments(clinic).find((x) => x.recall_weeks);
    if (!t) return [];
    rows = [{ id: "demo", business_id: "example", user_id: "demo", treatment_id: t.id, treatment_name: t.name, provider_id: null, provider_name: clinic.cfg.ask?.name || null, recall_weeks: t.recall_weeks,
      performed_at: new Date(Date.now() - (t.recall_weeks! - 1) * WEEK).toISOString(), notes: null, credit_used_cents: 0 }];
  } else {
    if (!patient.userId) return [];
    const { data } = await createClient().from("medspa_treatment_log").select("id, business_id, user_id, treatment_id, treatment_name, provider_id, provider_name, recall_weeks, performed_at, credit_used_cents")
      .eq("business_id", clinic.id).eq("user_id", patient.userId).order("performed_at", { ascending: false }).limit(60);
    rows = ((data ?? []) as Omit<TreatmentLogRow, "notes">[]).map((r) => ({ ...r, notes: null }));
  }
  return pickReminders(rows).map(({ row, due }) => {
    const t = treatmentById(clinic, row.treatment_id) ?? null;
    return { treatment: t, treatmentId: row.treatment_id, name: t?.name ?? row.treatment_name, lastVisit: row.performed_at, provider: row.provider_name?.trim() || null,
      due: due?.toISOString() ?? null, overdue: !!due && due.getTime() < Date.now() };
  });
}
