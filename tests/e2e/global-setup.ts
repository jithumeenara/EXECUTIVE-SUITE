import { saveSystemSettings } from "./settings-guard";

export default async function globalSetup() {
  await saveSystemSettings();
}
