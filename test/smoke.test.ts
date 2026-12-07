import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("unknown path returns 404", async () => {
	const res = await exports.default.fetch(
		new Request("https://it-pulse.test/nope"),
	);
	expect(res.status).toBe(404);
});
