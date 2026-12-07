import { createExecutionContext } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import * as db from "../src/db";
import { makeDeps } from "../src/deps";
import type { CollectMessage, Env } from "../src/env";
import { SOURCES } from "../src/sources";
import { handleRequest } from "../src/web/router";
import { clearDb, T0, testEnv } from "./helpers";

const sent: CollectMessage[] = [];
const queue = {
	sendBatch: async (ms: { body: CollectMessage }[]) =>
		void sent.push(...ms.map((m) => m.body)),
} as unknown as Queue<CollectMessage>;
const env = testEnv({ ADMIN_TOKEN: "secret", COLLECT_QUEUE: queue });

function call(path: string, init: RequestInit = {}, e: Env = env) {
	return handleRequest(
		new Request(`https://it-pulse.test${path}`, init),
		e,
		createExecutionContext(),
		makeDeps(e),
	);
}
const admin = (path: string, token = "secret") =>
	call(path, { method: "POST", headers: { authorization: `Bearer ${token}` } });
const count = (table: string) =>
	env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n");

async function seed() {
	const runId = Math.floor(Date.now() / 1000);
	await db.upsertItems(
		env.DB,
		"hn",
		runId,
		[
			{
				externalId: "h1",
				url: "https://a.example/1",
				title: "one",
				score: 10,
				comments: 1,
				publishedAt: runId - 60,
			},
		],
		runId,
	);
	await db.recordSourceRun(env.DB, {
		runId,
		sourceId: "hn",
		attempt: 1,
		ok: true,
		itemCount: 1,
		error: null,
		durationMs: 1,
		createdAt: runId,
	});
}

beforeEach(async () => {
	await clearDb(env.DB);
	sent.length = 0;
});

it("serves the latest digest as JSON", async () => {
	expect((await call("/api/latest")).status).toBe(404);
	await db.saveDigest(env.DB, {
		slot: T0,
		runId: null,
		status: "empty",
		aiUsed: false,
		items: [],
		keys: [],
		debug: [],
		createdAt: T0,
	});
	const res = await call("/api/latest");
	expect(res.headers.get("content-type")).toBe(
		"application/json; charset=utf-8",
	);
	const body = (await res.json()) as { id: number };
	expect(body).toMatchObject({ slot: T0, status: "empty", items: [] });
	const id = body.id;
	expect(await (await call(`/api/digests/${id}`)).json()).not.toHaveProperty(
		"debug",
	);
	expect(
		await (await call(`/api/digests/${id}?debug=1`)).json(),
	).toHaveProperty("debug");
	expect((await call("/api/digests/abc")).status).toBe(404);
});

it("rejects malformed digest ids without touching D1", async () => {
	const spy = vi.spyOn(env.DB, "prepare");
	for (const id of ["1.5", "-1", "1e3", "", "0", "abc"]) {
		const res = await call(`/api/digests/${id}`);
		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({ error: "not found" });
	}
	expect(spy).not.toHaveBeenCalled();
	spy.mockRestore();
});

it("answers 405 for non-read methods on read routes", async () => {
	for (const path of ["/api/latest", "/api/digests/1", "/status"]) {
		expect((await call(path, { method: "POST" })).status).toBe(405);
	}
});

it("reports source status", async () => {
	await seed();
	const body = (await (await call("/status")).json()) as {
		total: number;
		ok: number;
		sources: unknown[];
	};
	expect(body.total).toBe(SOURCES.length);
	expect(body.ok).toBe(1);
	expect(body.sources).toHaveLength(SOURCES.length);
});

it("guards the admin route", async () => {
	expect((await admin("/admin/run?step=collect", "wrong")).status).toBe(401);
	expect(
		(await call("/admin/run?step=collect", { method: "POST" })).status,
	).toBe(401);
	expect(
		(
			await call("/admin/run?step=collect", {
				method: "POST",
				headers: { authorization: "secret" },
			})
		).status,
	).toBe(401);
	expect((await call("/admin/run?step=collect")).status).toBe(405);
	expect(
		(
			await call(
				"/admin/run?step=collect",
				{ method: "POST" },
				testEnv({ ADMIN_TOKEN: undefined }),
			)
		).status,
	).toBe(404);
	expect((await admin("/admin/run?step=nope")).status).toBe(400);
});

it("collect enqueues every source", async () => {
	const body = (await (await admin("/admin/run?step=collect")).json()) as {
		runId: number;
		enqueued: number;
	};
	expect(body.enqueued).toBe(SOURCES.length);
	expect(sent[0]?.runId).toBe(body.runId);
});

it("digest previews by default and commits once when asked", async () => {
	await seed();
	const preview = (await (await admin("/admin/run?step=digest")).json()) as {
		preview: boolean;
		items: unknown[];
	};
	expect(preview.preview).toBe(true);
	expect(preview.items).toHaveLength(1);
	expect(await count("digests")).toBe(0);
	expect(await count("sent_keys")).toBe(0);

	const first = (await (
		await admin("/admin/run?step=digest&commit=1")
	).json()) as { created: boolean; digest: { id: number } };
	const second = (await (
		await admin("/admin/run?step=digest&commit=1")
	).json()) as { created: boolean; digest: { id: number } };
	expect(first.created).toBe(true);
	expect(second.created).toBe(false);
	expect(second.digest.id).toBe(first.digest.id);
	expect(await count("digests")).toBe(1);
});

it("digest preview accepts a valid model id and rejects a bad one", async () => {
	await seed();
	const models: string[] = [];
	const ai = {
		run: async (m: string) => {
			models.push(m);
			return { response: null };
		},
	} as unknown as Ai;
	const e = testEnv({
		ADMIN_TOKEN: "secret",
		COLLECT_QUEUE: queue,
		AI_ENABLED: "true",
		AI: ai,
	});
	const post = (path: string) =>
		call(
			path,
			{ method: "POST", headers: { authorization: "Bearer secret" } },
			e,
		);
	const ok = await post("/admin/run?step=digest&model=@cf/foo/bar-1.5");
	expect(ok.status).toBe(200);
	expect(models).toEqual(["@cf/foo/bar-1.5"]);
	for (const bad of ["gpt-4", "@cf/a b", "@cf/", "%40cf%2Fx%3Fy"]) {
		const res = await post(`/admin/run?step=digest&model=${bad}`);
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: "bad model" });
	}
	expect(models).toHaveLength(1);
});

it("digest commit ignores the model parameter", async () => {
	await seed();
	const models: string[] = [];
	const ai = {
		run: async (m: string) => {
			models.push(m);
			return { response: null };
		},
	} as unknown as Ai;
	const e = testEnv({
		ADMIN_TOKEN: "secret",
		COLLECT_QUEUE: queue,
		AI_ENABLED: "true",
		AI: ai,
		AI_MODEL: "@cf/default/model",
	});
	const res = await call(
		"/admin/run?step=digest&commit=1&model=bad",
		{ method: "POST", headers: { authorization: "Bearer secret" } },
		e,
	);
	expect(res.status).toBe(200);
	expect(models).toEqual(["@cf/default/model"]);
});

it("returns 500 without details on unexpected errors", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const spy = vi.spyOn(env.DB, "prepare").mockImplementation(() => {
		throw new Error("boom secret detail");
	});
	const res = await call("/api/latest");
	spy.mockRestore();
	expect(res.status).toBe(500);
	expect(await res.text()).toBe('{"error":"internal error"}');
	expect(log).toHaveBeenCalled();
	log.mockRestore();
});

it("returns 404 for unknown paths", async () => {
	expect((await call("/nope")).status).toBe(404);
});

it("answers HEAD with the same status and headers but no body", async () => {
	const res = await call("/api/latest", { method: "HEAD" });
	expect(res.status).toBe(404);
	expect(res.headers.get("content-type")).toBe(
		"application/json; charset=utf-8",
	);
	expect(await res.text()).toBe("");
});

it("answers 409 for commit=1 when there is no fresh collect run", async () => {
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	const res = await admin("/admin/run?step=digest&commit=1");
	spy.mockRestore();
	expect(res.status).toBe(409);
	expect(await res.json()).toEqual({
		created: false,
		digest: null,
		error: "no fresh collect run",
	});
	expect(await count("digests")).toBe(0);
	await seed();
	expect((await admin("/admin/run?step=digest&commit=1")).status).toBe(200);
});

it("lists every configured source and the last digest on /status", async () => {
	const empty = (await (await call("/status")).json()) as {
		sources: { sourceId: string; ok: boolean; error: string | null }[];
		lastDigest: unknown;
	};
	expect(empty.lastDigest).toBeNull();
	expect(empty.sources).toHaveLength(SOURCES.length);
	await seed();
	await admin("/admin/run?step=digest&commit=1");
	const body = (await (await call("/status")).json()) as typeof empty & {
		runId: number;
	};
	expect(body.sources.map((s) => s.sourceId)).toEqual(
		SOURCES.map((s) => s.id).sort(),
	);
	expect(body.sources.find((s) => s.sourceId === "hn")?.ok).toBe(true);
	const missing = body.sources.find((s) => s.sourceId !== "hn");
	expect(missing).toMatchObject({ ok: false, error: "no record" });
	expect(body.lastDigest).toMatchObject({
		status: "done",
		aiUsed: false,
		slackStatus: "skipped",
	});
	expect(Object.keys(body.lastDigest as object).sort()).toEqual(
		["aiUsed", "id", "slackStatus", "slot", "status"].sort(),
	);
});
