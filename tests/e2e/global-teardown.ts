import { restoreSystemSettings } from "./settings-guard";

export default async function globalTeardown() {
  await restoreSystemSettings();
}
