import { errorResponse } from "@/lib/api-errors";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * What an invite link shows before sign-in: the group's name and who made
 * it. Public on purpose; the long random code is what grants access.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/invites/[code]">) {
  try {
    const { code } = await ctx.params;
    if (!/^[0-9a-f]{32}$/.test(code)) {
      return Response.json({ error: "This invite link is not valid", code: "invite_invalid" }, { status: 404 });
    }
    // groups reaches profiles two ways (creator, and members), so the
    // relationship to follow has to be named.
    const { data, error } = await supabaseAdmin()
      .from("groups")
      .select("name, profiles!groups_created_by_fkey(display_name)")
      .eq("invite_code", code)
      .maybeSingle();
    if (error) throw new Error(`invite read failed: ${error.message}`);
    if (!data) return Response.json({ error: "This invite link is not valid", code: "invite_invalid" }, { status: 404 });
    return Response.json({
      name: data.name,
      invitedBy: (data.profiles as unknown as { display_name: string } | null)?.display_name ?? null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
