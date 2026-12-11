import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { RETURN_PATH_HEADER } from "@/lib/supabase/session-handoff";

/**
 * Send a signed-out visitor to this business's login, coming back to the page they asked for.
 *
 * The app layout already does this, but Next renders a layout and its page in parallel, so a
 * page can run before the layout's redirect lands. Pages that need the user call this instead
 * of reading `user!.id` (that crashed /app/rewards with "Cannot read properties of null").
 */
export function sendToLogin(slug: string): never {
  const back = headers().get(RETURN_PATH_HEADER) ?? "";
  const ok = /^\/(?:[a-z0-9-]+\/)?app(?:[/?#]|$)/.test(back);
  redirect(`/${slug}/login${ok ? `?next=${encodeURIComponent(back)}` : ""}`);
}
