import { getDb } from "@/server/db";

/** Names and roles for the login screen (never PINs). */
export async function GET() {
  const db = await getDb();
  const rows = await db.query<{ id: string; name: string; role: string }>(
    "select id, name, role from staff where active order by case role when 'owner' then 0 when 'manager' then 1 else 2 end, name",
  );
  return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
}
