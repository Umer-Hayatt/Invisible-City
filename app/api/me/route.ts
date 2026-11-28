import { DEMO_ACCOUNTS, DEMO_KEYS } from "@/lib/demo-accounts";
import { currentActor } from "@/lib/roles";
import { demoMode, session } from "@/lib/session";
import { sql } from "@/lib/sql";

/** Who the server thinks you are. The screens use this only to decide what to show; the API enforces it. */
export async function GET() {
  const [actor, who] = await Promise.all([currentActor(), session()]);
  // An NGO works as a Business; the screens only change its name.
  const [office] = actor?.officeId
    ? await sql().query<{ is_ngo: boolean }>("SELECT is_ngo FROM offices WHERE id = $1", [actor.officeId])
    : [];
  return Response.json({
    me: actor && {
      role: actor.role,
      email: actor.email,
      displayName: actor.displayName,
      phone: actor.phone,
      profileComplete: actor.profileComplete,
      suspended: actor.suspended,
      isDemo: actor.isDemo,
      officeId: actor.officeId,
      isNgo: !!office?.is_ngo,
      demoKey: who?.demoKey ?? null,
    },
    demoMode: demoMode(),
    demoAccounts: demoMode() ? DEMO_KEYS.map((k) => ({ key: k, name: DEMO_ACCOUNTS[k].name })) : [],
  });
}
