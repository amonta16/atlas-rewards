/** CP-342 · What Ask already knows about this patient: agreed to the AI notice, has a conversation, unread replies. */
import { cache } from "react";
import { createClient } from "@atlas/core/supabase/server";
import type { Clinic } from "./clinic";

export type AskMe = { agreed: boolean; thread: boolean; unread: number };
const NONE: AskMe = { agreed: false, thread: false, unread: 0 };

export const getAskMe = cache(async (clinic: Clinic, signedIn: boolean): Promise<AskMe> => {
  if (clinic.id === "example" || !signedIn) return NONE;
  const { data, error } = await createClient().rpc("ask_me", { p_business_id: clinic.id });
  return error || !data ? NONE : { ...NONE, ...(data as Partial<AskMe>) };
});
