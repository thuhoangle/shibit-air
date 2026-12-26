import type { Config } from "#worker/config.ts";
import { HttpError, errorResponse, redirect } from "#worker/http.ts";
import { identify } from "#worker/identity.ts";
import { finishLogin, startLogin } from "#worker/login.ts";
import { NOTICES_CRON, sendNotices } from "#worker/notices.ts";
import { route } from "#worker/routes.ts";
import { syncEveryone } from "#worker/sync.ts";

/** The only two addresses that answer someone who is not signed in. */
function answerStranger(request: Request, url: URL, config: Config): Promise<Response> | null {
  if (request.method !== "GET") return null;
  if (url.pathname === "/api/login") return startLogin(config, url.origin);
  if (url.pathname === "/api/login/callback") return finishLogin(config, request, url);
  return null;
}

/** A link into the API opens as a page, where an error would be bare text with no way back. */
function refuse(request: Request, { status, code }: HttpError): Response {
  const isPage = request.headers.get("Sec-Fetch-Mode") === "navigate";
  return isPage && (status === 401 || status === 403) ? redirect("/") : errorResponse(status, code);
}

async function answer(request: Request, config: Config): Promise<Response> {
  try {
    const url = new URL(request.url);
    const login = answerStranger(request, url, config);
    if (login) return await login;
    const userId = await identify(request, config);
    return await route({ request, url, config, userId });
  } catch (error) {
    if (error instanceof HttpError) return refuse(request, error);
    // The message could quote stored data, so only the kind of error is logged.
    console.error("request-failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(500, "internal");
  }
}

export default {
  async fetch(request, env) {
    const response = await answer(request, env);
    response.headers.set("Cache-Control", "no-store");
    return response;
  },
  async scheduled(controller, env) {
    const { cron, scheduledTime } = controller;
    // A run can start late, and a message must not go out after the bedtime it names.
    if (cron === NOTICES_CRON) await sendNotices(env, Date.now());
    else await syncEveryone(env, new Date(scheduledTime));
  },
} satisfies ExportedHandler<Env>;
