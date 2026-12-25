import { io } from "next/cache";
import Link from "next/link";
import "@/app/map.css";
import { signedIn } from "@/components/page-boundary";
import { BackLink, PageHeader } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { mapPlaces, mapProblem } from "@/server/map-data";
import { MapScreen } from "./map-screen";

// മാപ്പും സ്ഥലങ്ങളും (REBUILD.md 12): the map and the list of the same places. `?v=list` is the list.
export default signedIn(async function MapPage({ searchParams }: PageProps<"/map">) {
  await io();
  const [t, q, places, problem] = await Promise.all([getDictionary(), searchParams, mapPlaces(new Date()), mapProblem()]);
  const list = q.v === "list";
  return (
    <>
      <PageHeader
        title={t.map.title}
        leading={<BackLink href="/more" label={t.common.back} />}
        trailing={
          problem ? null : (
            <Link href={list ? "/map" : "/map?v=list"} replace className="head-link press">
              {list ? t.map.toMap : t.map.list}
            </Link>
          )
        }
      />
      <MapScreen places={places} problem={problem} list={list} />
    </>
  );
});
