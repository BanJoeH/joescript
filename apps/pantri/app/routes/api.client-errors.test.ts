import { afterEach, describe, expect, it, vi } from "vitest";

import { action } from "./api.client-errors";

function post(body: string, headers: Record<string, string> = {}) {
  const request = new Request("https://pantri.example/api/client-errors", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json", ...headers },
  });
  return action({ request } as Parameters<typeof action>[0]);
}

describe("client error reports", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs a same-origin report", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await post(JSON.stringify({ kind: "react-uncaught", message: "boom" }), {
      Origin: "https://pantri.example",
    });
    expect(response.status).toBe(204);
    expect(log).toHaveBeenCalledWith("[client-error]", expect.stringContaining('"message":"boom"'));
  });

  it("refuses other sites, bad JSON and huge bodies", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post('{"message":"x"}', { Origin: "https://evil.example" })).status).toBe(403);
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ message: "x".repeat(20_000) }))).status).toBe(413);
    expect(log).not.toHaveBeenCalled();
  });
});
