import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, vi } from "vitest";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(() => {
	vi.spyOn(globalThis, "fetch").mockRejectedValue(
		new Error("network disabled in tests"),
	);
});
afterEach(() => {
	vi.restoreAllMocks();
});
