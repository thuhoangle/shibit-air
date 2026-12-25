import { createSample } from "#shared/sample.ts";

export default {
  fetch(request) {
    if (new URL(request.url).pathname === "/api/snapshot") return Response.json(createSample());
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler;
