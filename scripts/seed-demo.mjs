// Creates the phase 1 demo group and its three members. Safe to run twice.
// Usage: node scripts/seed-demo.mjs
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const GROUP_ID = "00000000-0000-4000-8000-000000000001";
const MEMBERS = [
  { name: "Venki", role: "owner" },
  { name: "Isha", role: "member" },
  { name: "Pooja", role: "member" },
];

function check(result, what) {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

const existing = check(
  await admin.from("memberships").select("user_id").eq("group_id", GROUP_ID),
  "read memberships",
);
if (existing.length > 0) {
  console.log(`Demo group already has ${existing.length} members. Nothing to do.`);
  process.exit(0);
}

const userIds = [];
for (const member of MEMBERS) {
  // These accounts are never signed in to; the password is thrown away.
  const created = await admin.auth.admin.createUser({
    email: `demo-${member.name.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (created.error) throw new Error(`create user: ${created.error.message}`);
  const id = created.data.user.id;
  userIds.push(id);
  check(
    await admin.from("profiles").insert({
      id,
      display_name: member.name,
      speak_lang: "te-IN",
      listen_lang: "te-IN",
    }),
    "insert profile",
  );
}

check(
  await admin.from("groups").upsert({
    id: GROUP_ID,
    name: "Demo family",
    type: "family",
    created_by: userIds[0],
  }),
  "insert group",
);
check(
  await admin.from("memberships").insert(
    MEMBERS.map((m, i) => ({ group_id: GROUP_ID, user_id: userIds[i], role: m.role })),
  ),
  "insert memberships",
);
console.log("Seeded the demo group with", MEMBERS.map((m) => m.name).join(", "));
