import Link from "next/link";

/** An address the app does not have. No language is known here, so both stand on it. */
export default function NotFound() {
  return (
    <main className="page-body">
      <div className="empty">
        <p lang="ml">ഈ പേജ് കണ്ടില്ല.</p>
        <p>Page not found.</p>
      </div>
      <Link href="/" className="btn-big btn-sec">
        Executive Suite
      </Link>
    </main>
  );
}
