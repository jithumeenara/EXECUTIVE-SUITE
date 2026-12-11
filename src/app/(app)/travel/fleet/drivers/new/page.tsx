// Drivers are added under Staff now (one form for everyone without a login).
import { permanentRedirect } from "next/navigation";

export default function NewDriverPage() {
  permanentRedirect("/staff/new");
}
