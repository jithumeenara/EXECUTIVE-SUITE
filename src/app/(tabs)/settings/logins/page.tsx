import { redirect } from "next/navigation";
import { signedIn } from "@/components/page-boundary";

// Logins are part of the people's list now (DECISIONS 36); old links go there.
export default signedIn(async function LoginsPage() {
  redirect("/settings/people");
}, "accounts");
