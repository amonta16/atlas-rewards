import { socialFor } from "@/lib/social-settings";
import CustomerLogin from "./login-form";

/** Server part of the sign-in screen: works out whether Apple / Google show here (lib/social-settings.ts). */
export default async function LoginPage({ params, searchParams }: { params: { business: string }; searchParams: { preview_social?: string } }) {
  const social = await socialFor(params.business, searchParams.preview_social);
  return <CustomerLogin social={social} />;
}
