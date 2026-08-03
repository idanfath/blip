import { describe, expect, test } from "bun:test";

import { fetchWithTimeout } from "@src/shared/http/fetch-with-timeout.ts";

describe("fetchWithTimeout", () => {
  test("adds a timeout while preserving caller cancellation", async () => {
    const controller = new AbortController();
    const captured: { signal?: AbortSignal } = {};

    const response = await fetchWithTimeout(
      "https://example.com",
      { signal: controller.signal },
      1_000,
      async (_input, init) => {
        captured.signal = init?.signal ?? undefined;
        return new Response(null, { status: 204 });
      },
    );

    const requestSignal = captured.signal;

    if (!requestSignal) {
      throw new Error("expected fetch signal to be captured");
    }

    expect(response.status).toBe(204);
    expect(requestSignal).not.toBe(controller.signal);
    expect(requestSignal.aborted).toBe(false);

    controller.abort();

    expect(requestSignal.aborted).toBe(true);
  });
});
