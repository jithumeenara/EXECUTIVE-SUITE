import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { peopleOptions, programmeOptions } from "@/server/options";
import { TaskForm } from "../task-form";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).tasks.form.addTitle };
}

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const user = await requireUser(MANAGERS);
  const t = (await getDictionary()).tasks.form;
  const sp = await searchParams;
  const [people, programmes] = await Promise.all([peopleOptions(user.role), programmeOptions(user)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t.addTitle} back={{ href: "/tasks", label: t.back }} />
      <Card>
        <CardBody className="pt-4 sm:pt-5">
          <TaskForm
            people={people}
            programmes={programmes}
            values={{
              title: "",
              description: "",
              priority: "MEDIUM",
              status: "OPEN",
              dueAt: "",
              assigneeId: user.id,
              programmeId: typeof sp.programme === "string" ? sp.programme : "",
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
