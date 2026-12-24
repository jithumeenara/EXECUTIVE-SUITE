import { suspended } from "@/components/page-boundary";
import { LineCard } from "@/components/ui/tint-card";
import { Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { Tabs } from "@/components/ui/tabs";
import { getDictionary } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { SheetDemo } from "./sheet-demo";

export default suspended(async function PartsPage({ searchParams }: PageProps<"/parts">) {
  const t = await getDictionary();
  const view = (await searchParams).view === "week" ? "week" : "month";
  return (
    <>
      <PageHeader title={t.parts.title}>
        <div className="head-row">
          <Tabs
            label={t.calendar.view}
            current={view}
            tabs={[
              { key: "month", label: t.calendar.month, href: "/parts?view=month" },
              { key: "week", label: t.calendar.week, href: "/parts?view=week" },
            ]}
          />
        </div>
      </PageHeader>
      <PageBody>
        <LineCard status="next" href="/parts/today" kicker={`${t.today.next} · ${fmt(t.today.left, { time: "7:04" })}`} title="ക്ഷേത്രോത്സവ ഉദ്ഘാടനം" />
        <SectionTitle>{t.today.title}</SectionTitle>
        <ListBox>
          <ListRow href="/parts/today" icon="today" title={t.today.title} note="app-01" />
          <ListRow href="/parts/programmes" icon="programmes" title={t.programmes.title} note="app-03" />
          <ListRow href="/more" icon="more" title={t.more.title} note="app-05" />
        </ListBox>
        <SectionTitle>Sheet</SectionTitle>
        <SheetDemo />
        <Note>
          {t.common.sample}
        </Note>
      </PageBody>
    </>
  );
});
