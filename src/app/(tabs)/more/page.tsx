import { signedIn } from "@/components/page-boundary";
import { ListBox, ListRow } from "@/components/ui/list-box";
import { PageBody, PageHeader } from "@/components/ui/page";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { getDictionary } from "@/i18n/server";

// കൂടുതൽ: only these five (brief section 3).
export default signedIn(async function MorePage() {
  const t = await getDictionary();
  const m = t.more;
  return (
    <>
      <PageHeader title={m.title} />
      <PageBody>
        <ListBox spaced>
          <ListRow href="/profile" icon="profile" tone="blue" title={m.profile} note={m.profileNote} />
          <ListRow href="/map" icon="map" tone="green" title={m.map} note={m.mapNote} />
          <ListRow href="/todo" icon="todo" tone="yellow" title={m.todo} note={m.todoNote} />
          <ListRow href="/reports" icon="reports" tone="violet" title={m.reports} note={m.reportsNote} />
          <ListRow href="/settings" icon="settings" tone="grey" title={m.settings} note={m.settingsNote} />
        </ListBox>
        <div className="more-lang">
          <LanguageToggle />
        </div>
      </PageBody>
    </>
  );
});
