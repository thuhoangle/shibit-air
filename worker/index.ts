import type { Config } from "#worker/config.ts";
import { HttpError, errorResponse } from "#worker/http.ts";
import { identify } from "#worker/identity.ts";
import { sendNotices } from "#worker/notices.ts";
import { route } from "#worker/routes.ts";
import { syncEveryone } from "#worker/sync.ts";

async function answer(request: Request, config: Config): Promise<Response> {
  try {
    const userId = await identify(request, config);
    return await route({ request, url: new URL(request.url), config, userId });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.status, error.code);
    // The message could quote stored data, so only the kind of error is logged.
    console.error("request-failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(500, "internal");
  }
}

/** Apart from the sync, so each run stays within the free plan's CPU time. */
const NOTICES_CRON = "22 * * * *";

export default {
  async fetch(request, env) {
    const response = await answer(request, env);
    response.headers.set("Cache-Control", "no-store");
    return response;
  },
  async scheduled(controller, env) {
    const { cron, scheduledTime } = controller;
    if (cron === NOTICES_CRON) await sendNotices(env, scheduledTime);
    else await syncEveryone(env, new Date(scheduledTime));
  },
} satisfies ExportedHandler<Env>;
