import type { Metadata } from "next";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { peopleOptions, programmeOptions } from "@/server/options";
import { TaskForm } from "../task-form";

export const metadata: Metadata = { title: "Add task" };

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const user = await requireUser(MANAGERS);
  const sp = await searchParams;
  const [people, programmes] = await Promise.all([peopleOptions(), programmeOptions(user)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add task" back={{ href: "/tasks", label: "Tasks" }} />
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
