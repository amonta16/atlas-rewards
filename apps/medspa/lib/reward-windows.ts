/** CP-336 · This patient's open and lapsed reward windows, and the state of every reward for them. */
import { cache } from "react";
import { createClient } from "@atlas/core/supabase/server";
import type { Clinic } from "./clinic";
import type { Patient } from "./patient";
import { DEFAULT_TIMEZONE } from "./expiry";
import { rewardState, type RewardState } from "./reward-state";

const getWindows = cache(async (membershipId: string): Promise<Record<string, string>> => {
  const { data } = await createClient().from("reward_unlocks").select("reward_id, expires_at").eq("membership_id", membershipId);
  return Object.fromEntries(((data ?? []) as { reward_id: string; expires_at: string }[]).map((w) => [w.reward_id, w.expires_at]));
});

export async function getRewardStates(clinic: Clinic, patient: Patient): Promise<Record<string, RewardState>> {
  const real = !(clinic.isExample && clinic.id === "example") && patient.membershipId;
  const windows = real && clinic.rewards.some((r) => r.expires_after_days) ? await getWindows(patient.membershipId!) : {};
  return Object.fromEntries(clinic.rewards.map((r) => [r.id, rewardState(r, {
    signedIn: patient.signedIn, points: patient.points, closesAt: windows[r.id], timezone: clinic.timezone ?? DEFAULT_TIMEZONE, treatments: clinic.cfg.treatments,
  })]));
}
