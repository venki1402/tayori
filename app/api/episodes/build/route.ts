import { errorResponse } from "@/lib/api-errors";
import { DEMO_GROUP_ID, DEMO_LANGS } from "@/lib/demo";
import { requirePasscode } from "@/lib/guard";
import { istDate } from "@/lib/pipeline/dates";
import { buildEpisode } from "@/lib/pipeline/episode";

export const maxDuration = 300;

/** "Close today's show": builds the episode, or returns the one that exists. */
export async function POST(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;
  try {
    const body = (await request.json().catch(() => ({}))) as { force?: boolean };
    const result = await buildEpisode(DEMO_GROUP_ID, istDate(), DEMO_LANGS, {
      force: body.force === true,
    });
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
