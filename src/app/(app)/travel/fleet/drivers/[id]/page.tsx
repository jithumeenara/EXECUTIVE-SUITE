// Drivers are edited under Staff now; old links keep working.
import { permanentRedirect } from "next/navigation";

export default async function DriverPage({ params }: PageProps<"/travel/fleet/drivers/[id]">) {
  const { id } = await params;
  permanentRedirect(`/staff/${encodeURIComponent(id)}`);
}
