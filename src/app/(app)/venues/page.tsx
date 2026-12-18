import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { MANAGERS, requireUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { mapsUrl } from "@/lib/labels";
import { placeLine } from "@/lib/place-region";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).venues.list.title };
}

export default async function VenuesPage({ searchParams }: PageProps<"/venues">) {
  await requireUser(MANAGERS);
  const t = (await getDictionary()).venues.list;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const venues = await prisma.venue.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { district: { contains: q, mode: "insensitive" } }, { state: { contains: q, mode: "insensitive" } }, { country: { contains: q, mode: "insensitive" } }, { address: { contains: q, mode: "insensitive" } }] } : {},
    include: { _count: { select: { programmes: true } } },
    orderBy: { name: "asc" },
    take: 300,
  });

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.desc}
        add={{ href: "/venues/new", label: t.add }}
      />
      <form className="mb-4" role="search">
        <label htmlFor="venue-q" className="sr-only">
          {t.searchLabel}
        </label>
        <input
          id="venue-q"
          name="q"
          defaultValue={q}
          placeholder={t.searchPlaceholder}
          className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3 focus:border-brand-600 focus:outline-none sm:max-w-md"
        />
      </form>
      {venues.length === 0 ? (
        <EmptyState title={q ? t.noMatch : t.none} action={<ButtonLink href="/venues/new">{t.add}</ButtonLink>} />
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
                    <p className="text-sm text-muted">{[v.address, placeLine(v)].filter(Boolean).join(" · ") || t.noAddress}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {v._count.programmes === 1 ? t.oneProgramme : fmt(t.programmes, { count: v._count.programmes })}
                      {v.contactName ? ` · ${v.contactName}` : ""}
                      {v.contactPhone ? ` · ${v.contactPhone}` : ""}
                    </p>
                  </div>
                  {map && (
                    <a href={map} target="_blank" rel="noreferrer" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
                      {t.map}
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
