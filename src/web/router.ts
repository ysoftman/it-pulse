import { enqueueCollect } from "../collect/pipeline";
import { CONFIG } from "../config";
import {
	addSubscriber,
	countSubscribers,
	getDigest,
	lastDigestSummary,
	listDigests,
	removeSubscriber,
	sourceStatus,
} from "../db";
import { type Deps, makeDeps } from "../deps";
import { buildDigest, runDigest } from "../digest";
import type { Env } from "../env";
import { isSlackWebhook, sendSlack, welcomeMessage } from "../slack";
import { SOURCES } from "../sources";
import { latestRegularSlot } from "../time";
import type { DigestView, SourceRun } from "../types";
import { parseSlackNotice, renderPage, type SlackNotice } from "./page";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" };
const RECENT_LIMIT = 14;

const notFound = () => json({ error: "not found" }, 404);
const nowSec = () => Math.floor(Date.now() / 1000);

function isRead(req: Request): boolean {
	return req.method === "GET" || req.method === "HEAD";
}

function methodNotAllowed(allow: string): Response {
	return new Response(JSON.stringify({ error: "method not allowed" }), {
		status: 405,
		headers: { ...JSON_HEADERS, allow },
	});
}

async function sha256(text: string): Promise<ArrayBuffer> {
	return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

async function tokenMatches(header: string | null, token: string) {
	const prefix = "Bearer ";
	if (header === null || !header.startsWith(prefix)) return false;
	const [a, b] = await Promise.all([
		sha256(header.slice(prefix.length)),
		sha256(token),
	]);
	return crypto.subtle.timingSafeEqual(a, b);
}

async function adminRun(
	req: Request,
	url: URL,
	env: Env,
	deps: Deps,
): Promise<Response> {
	if (!env.ADMIN_TOKEN) return notFound();
	if (req.method !== "POST") return methodNotAllowed("POST");
	if (
		!(await tokenMatches(req.headers.get("authorization"), env.ADMIN_TOKEN))
	) {
		return json({ error: "unauthorized" }, 401);
	}
	const step = url.searchParams.get("step");
	if (step === "collect") {
		const runId = nowSec();
		return json({ runId, enqueued: await enqueueCollect(env, runId) });
	}
	if (step === "digest") {
		const now = nowSec();
		if (url.searchParams.get("commit") === "1") {
			const result = await runDigest(env, latestRegularSlot(now), now, deps);
			if (result.digest === null) {
				return json(
					{ created: false, digest: null, error: "no fresh collect run" },
					409,
				);
			}
			return json(result);
		}
		const model = url.searchParams.get("model");
		if (model !== null && !/^@cf\/[A-Za-z0-9._/-]+$/.test(model)) {
			return json({ error: "bad model" }, 400);
		}
		const previewDeps = model === null ? deps : makeDeps(env, model);
		return json({
			preview: true,
			...(await buildDigest(env, now, previewDeps)),
		});
	}
	return json({ error: "unknown step" }, 400);
}

/** 버전 메타데이터의 업로드 시각 (epoch 초). 로컬 등에서 비어 있으면 null. */
function deployedAtSec(env: Env): number | null {
	const ms = Date.parse(env.CF_VERSION_METADATA?.timestamp ?? "");
	return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : null;
}

async function htmlPage(
	env: Env,
	digest: DigestView | null,
	notice: SlackNotice | null = null,
): Promise<Response> {
	const [recent, { runs }, count] = await Promise.all([
		listDigests(env.DB, RECENT_LIMIT),
		sourceStatus(env.DB),
		countSubscribers(env.DB),
	]);
	const status = {
		total: SOURCES.length,
		ok: runs.filter((r) => r.ok === true).length,
	};
	const slack = { count, max: CONFIG.maxSubscribers, notice };
	const deployedAt = deployedAtSec(env);
	return new Response(
		renderPage({ digest, recent, status, slack, deployedAt }),
		{ headers: HTML_HEADERS },
	);
}

// 폼 하나는 웹훅 주소 하나라 이보다 클 일이 없다. 큰 본문은 파싱하지 않는다.
const SLACK_FORM_MAX_BYTES = 2048;

function backToPage(notice: SlackNotice): Response {
	return new Response(null, {
		status: 303,
		headers: { location: `/?slack=${notice}#slack` },
	});
}

/** 페이지의 슬랙 등록·해지 폼. 결과는 첫 페이지로 돌려보내 보여 준다. */
async function slackForm(
	req: Request,
	url: URL,
	env: Env,
	deps: Deps,
): Promise<Response> {
	const length = req.headers.get("content-length");
	if (length === null || !(Number(length) <= SLACK_FORM_MAX_BYTES)) {
		return backToPage("invalid");
	}
	let action: string;
	let webhook: string;
	try {
		const form = await req.formData();
		action = String(form.get("action") ?? "");
		webhook = String(form.get("webhook") ?? "").trim();
	} catch {
		return backToPage("invalid");
	}
	if (!isSlackWebhook(webhook)) return backToPage("invalid");

	if (action === "unsubscribe") {
		return backToPage(
			(await removeSubscriber(env.DB, webhook)) ? "removed" : "notfound",
		);
	}
	if (action !== "subscribe") return backToPage("invalid");

	const added = await addSubscriber(
		env.DB,
		webhook,
		nowSec(),
		CONFIG.maxSubscribers,
	);
	if (added !== "added") return backToPage(added);
	// 자리를 먼저 잡고 확인 메시지를 보낸다. 슬랙이 받지 않으면 자리를 돌려준다.
	const pageUrl = env.PUBLIC_URL ?? url.origin;
	const sent = await sendSlack(webhook, welcomeMessage(pageUrl), deps.fetch);
	if (sent === "sent") return backToPage("added");
	await removeSubscriber(env.DB, webhook);
	return backToPage("failed");
}

async function route(
	req: Request,
	env: Env,
	_ctx: ExecutionContext,
	deps: Deps,
): Promise<Response> {
	const url = new URL(req.url);
	const path = url.pathname;

	if (path === "/") {
		if (!isRead(req)) return methodNotAllowed("GET, HEAD");
		return htmlPage(
			env,
			await getDigest(env.DB, "latest", false),
			parseSlackNotice(url.searchParams.get("slack")),
		);
	}

	if (path === "/slack") {
		if (req.method !== "POST") return methodNotAllowed("POST");
		return slackForm(req, url, env, deps);
	}

	const pageMatch = /^\/d\/([^/]*)$/.exec(path);
	if (pageMatch) {
		if (!isRead(req)) return methodNotAllowed("GET, HEAD");
		const raw = pageMatch[1] ?? "";
		const id = /^\d+$/.test(raw) ? Number(raw) : 0;
		if (!Number.isSafeInteger(id) || id < 1) return notFound();
		const digest = await getDigest(env.DB, id, false);
		return digest ? htmlPage(env, digest) : notFound();
	}

	if (path === "/api/latest") {
		if (!isRead(req)) return methodNotAllowed("GET, HEAD");
		const digest = await getDigest(env.DB, "latest", false);
		return digest ? json(digest) : json({ error: "no digest" }, 404);
	}

	const digestMatch = /^\/api\/digests\/([^/]*)$/.exec(path);
	if (digestMatch) {
		if (!isRead(req)) return methodNotAllowed("GET, HEAD");
		const raw = digestMatch[1] ?? "";
		const id = /^\d+$/.test(raw) ? Number(raw) : 0;
		if (!Number.isSafeInteger(id) || id < 1) return notFound();
		const digest = await getDigest(
			env.DB,
			id,
			url.searchParams.get("debug") === "1",
		);
		return digest ? json(digest) : notFound();
	}

	if (path === "/status") {
		if (!isRead(req)) return methodNotAllowed("GET, HEAD");
		const [{ runId, runs }, lastDigest] = await Promise.all([
			sourceStatus(env.DB),
			lastDigestSummary(env.DB),
		]);
		const byId = new Map(runs.map((r) => [r.sourceId, r]));
		const sources = SOURCES.map(
			(s): SourceRun =>
				byId.get(s.id) ?? {
					runId: runId ?? 0,
					sourceId: s.id,
					attempt: 0,
					ok: false,
					itemCount: 0,
					error: "no record",
					durationMs: 0,
					createdAt: 0,
				},
		).sort((a, b) => (a.sourceId < b.sourceId ? -1 : 1));
		return json({
			runId,
			total: SOURCES.length,
			ok: runs.filter((r) => r.ok === true).length,
			sources,
			lastDigest,
		});
	}

	if (path === "/admin/run") return adminRun(req, url, env, deps);

	return notFound();
}

export async function handleRequest(
	req: Request,
	env: Env,
	ctx: ExecutionContext,
	deps: Deps,
): Promise<Response> {
	let res: Response;
	try {
		res = await route(req, env, ctx, deps);
	} catch (err) {
		console.error("request failed", err);
		res = json({ error: "internal error" }, 500);
	}
	if (req.method !== "HEAD") return res;
	return new Response(null, { status: res.status, headers: res.headers });
}
