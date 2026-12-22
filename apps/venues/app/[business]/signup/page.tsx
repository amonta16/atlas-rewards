import { socialFor } from "@/lib/social-settings";
import CustomerSignup from "./signup-form";

/** Server part of the sign-up screen: works out whether Apple / Google show here (lib/social-settings.ts). */
export default async function SignupPage({ params, searchParams }: { params: { business: string }; searchParams: { preview_social?: string; finish?: string } }) {
  const social = await socialFor(params.business, searchParams.preview_social);
  return <CustomerSignup social={social} finishing={searchParams.finish === "1"} />;
}
