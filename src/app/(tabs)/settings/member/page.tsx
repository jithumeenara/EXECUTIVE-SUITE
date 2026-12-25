import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageBody, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { todayKey } from "@/lib/time";
import { getMember } from "@/server/member";
import { MemberForm } from "./member-form";

// Settings → MP / MLA, term. The only place where these are stored; the profile shows them.
export default signedIn(async function MemberPage({ searchParams }: PageProps<"/settings/member">) {
  await io();
  const t = await getDictionary();
  const first = (await searchParams).first === "1";
  const member = await getMember();
  return (
    <>
      <PageHeader title={t.member.title} leading={<BackLink href={first ? "/setup" : "/settings?tab=office"} label={t.common.back} />} />
      <PageBody>
        <MemberForm member={member} today={todayKey()} next={first ? "/" : "/settings?tab=office"} />
      </PageBody>
    </>
  );
});
