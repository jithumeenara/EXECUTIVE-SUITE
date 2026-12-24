import { notFound } from "next/navigation";

// Pages that show the shared parts with invented sample details, to compare them with the
// prototypes. Development only: they do not exist in a production build, and nothing here is
// stored in a database.
export default function PartsLayout({ children }: LayoutProps<"/parts">) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
