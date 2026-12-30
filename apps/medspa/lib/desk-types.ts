/**
 * Desk row shapes shared by the desk and Atlas's rules. Keep this file free of imports: the venues app
 * tests lib/atlas.ts, and Vercel builds that app without the workspace packages (@atlas/core).
 */
export type DueRow = { membership_id: string; full_name: string | null; phone: string | null; points_balance: number; treatment_name: string; performed_at: string; due_at: string; has_upcoming_booking: boolean; visit_count: number | null; user_id: string; email: string | null; tier: string | null; joined_at: string | null };
/** CP-336: one of the two gifts a patient chooses between. */
export type GiftChoice = {
  name: string; treatment_id: string | null; discount_type: "percent" | "flat_cents" | "reward";
  discount_value: number | null; gift_reward_id: string | null; image_url: string | null;
};
export type GiftOffer = {
  template_id: string; slug: string; name: string; emoji: string | null; description: string | null; default_image_url: string | null;
  trigger_type: "date" | "birthday" | "anniversary" | "signup" | "inactivity"; trigger_config: Record<string, unknown>;
  config_id: string | null; is_active: boolean; custom_title: string | null; custom_description: string | null; custom_image_url: string | null;
  discount_type: "none" | "percent" | "flat_cents" | "points_bonus" | "reward"; discount_value: number | null;
  voice_message_url: string | null; gift_reward_id: string | null; custom_trigger_config: Record<string, unknown> | null;
  /** CP-336: set = the patient picks one of these two; empty = the single gift above. */
  gifts?: [GiftChoice, GiftChoice] | null;
};
export type InactivePatient = { membership_id: string; full_name: string | null; email: string | null; phone: string | null; last_visit_at: string | null; days_since_last: number | null; visit_count: number; joined_at?: string | null };
export type DeskOffer = { id: string | null; title: string; description: string | null; image_url: string | null; expires_at: string | null; is_active: boolean; is_featured: boolean };
