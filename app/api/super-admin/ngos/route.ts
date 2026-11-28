import { listDepartments } from "@/lib/authority";
import { listBusinesses } from "@/lib/directory";
import { addNgo, listNgoRegistrations, type AddNgoInput } from "@/lib/registration";
import { requireRole } from "@/lib/roles";

/** Super Admin: the NGO registrations of their own world (waiting ones first), the approved NGOs, and the Departments. */
export async function GET() {
  const actor = await requireRole("super_admin");
  if (actor instanceof Response) return actor;
  const [registrations, businesses, departments] = await Promise.all([
    listNgoRegistrations(actor.isDemo),
    listBusinesses(actor.isDemo),
    listDepartments(),
  ]);
  return Response.json({ registrations, ngos: businesses.filter((b) => b.is_ngo), departments });
}

/** Super Admin: add an NGO directly, already approved, with the Google email it will sign in with. */
export async function POST(req: Request) {
  const actor = await requireRole("super_admin");
  if (actor instanceof Response) return actor;
  const out = await addNgo((await req.json().catch(() => ({}))) as AddNgoInput, actor.isDemo);
  if (!out.ok) return Response.json({ error: out.error }, { status: out.error === "email_taken" ? 409 : 400 });
  return Response.json({ id: out.id }, { status: 201 });
}
