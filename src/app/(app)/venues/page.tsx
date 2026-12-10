import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, Plus } from "lucide-react";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { mapsUrl } from "@/lib/labels";

export const metadata: Metadata = { title: "Venues" };

export default async function VenuesPage({ searchParams }: PageProps<"/venues">) {
  await requireUser(MANAGERS);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const venues = await prisma.venue.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { district: { contains: q, mode: "insensitive" } }, { address: { contains: q, mode: "insensitive" } }] } : {},
    include: { _count: { select: { programmes: true } } },
    orderBy: { name: "asc" },
    take: 300,
  });

  return (
    <>
      <PageHeader
        title="Venues"
        description="Places where programmes happen. Map links open Google Maps (free, no API key)."
        actions={
          <ButtonLink href="/venues/new">
            <Plus className="size-4" aria-hidden="true" /> Add venue
          </ButtonLink>
        }
      />
      <form className="mb-4" role="search">
        <label htmlFor="venue-q" className="sr-only">
          Search venues
        </label>
        <input
          id="venue-q"
          name="q"
          defaultValue={q}
          placeholder="Search by name, district or address"
          className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
        />
      </form>
      {venues.length === 0 ? (
        <EmptyState title={q ? "No venues match your search" : "No venues yet"} action={<ButtonLink href="/venues/new">Add venue</ButtonLink>} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {venues.map((v) => {
              const map = mapsUrl(v);
              return (
                <li key={v.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <MapPin className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/venues/${v.id}/edit`} className="font-semibold hover:underline">
                      {v.name}
                    </Link>
                    <p className="text-sm text-muted">{[v.address, v.district].filter(Boolean).join(", ") || "No address"}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {v._count.programmes} programme{v._count.programmes === 1 ? "" : "s"}
                      {v.contactName ? ` · ${v.contactName}` : ""}
                      {v.contactPhone ? ` · ${v.contactPhone}` : ""}
                    </p>
                  </div>
                  {map && (
                    <a href={map} target="_blank" rel="noreferrer" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
                      Map
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
