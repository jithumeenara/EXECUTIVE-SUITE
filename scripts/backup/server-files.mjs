// A database folder brought back from a base backup has no settings when the server keeps them in
// /etc/postgresql (Ubuntu, Debian), so PostgreSQL would not start on it. This writes the missing ones:
// reachable only through a local socket by the operating-system user of the same name, never over the
// network. Files that are there are left alone.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILES = {
  "postgresql.conf": "# Written by scripts/backup: a restored copy, for looking only.\nlisten_addresses = ''\n",
  "pg_hba.conf": "# Written by scripts/backup: local socket, same user name only.\nlocal all all peer\n",
  "pg_ident.conf": "# Written by scripts/backup.\n",
};

/** Writes the settings files missing from `data`; returns their names. */
export function serverFiles(data) {
  const made = [];
  for (const [name, text] of Object.entries(FILES)) {
    const path = join(data, name);
    if (existsSync(path)) continue;
    writeFileSync(path, text, { mode: 0o600 });
    made.push(name);
  }
  return made;
}
