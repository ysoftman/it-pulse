import { CONFIG } from "./config";
import { formatSourceRef } from "./format";
import { formatKst } from "./time";
import type { DigestView } from "./types";

/** 슬랙 mrkdwn에서 제어 문자인 &, <, >를 이스케이프한다. &를 먼저 바꾼다. */
export function escapeSlack(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function isHttpUrl(url: string): boolean {
	try {
		const { protocol } = new URL(url);
		return protocol === "http:" || protocol === "https:";
	} catch {
		return false;
	}
}

/** `<주소|제목>` 안에 들어갈 주소. |는 퍼센트 인코딩, &, <, >는 이스케이프. */
function linkTarget(url: string): string {
	return escapeSlack(url).replace(/\|/g, "%7C");
}

export function formatSlack(
	digest: DigestView,
	publicUrl?: string,
): { text: string } {
	const lines = [`*IT 소식 · ${formatKst(digest.slot)}*`];
	for (const item of digest.items) {
		const title = escapeSlack(item.title);
		const head = isHttpUrl(item.url)
			? `<${linkTarget(item.url)}|${title}>`
			: title;
		const summary = item.summary ? ` — ${escapeSlack(item.summary)}` : "";
		lines.push(`${item.rank}. ${head}${summary}`);
		lines.push(
			`    ${escapeSlack(item.sources.map(formatSourceRef).join(", "))}`,
		);
	}
	if (publicUrl) lines.push(`전체 보기: ${publicUrl}`);
	return { text: lines.join("\n") };
}

/** 던지지 않는다. 실패는 전부 false. 웹훅 주소는 비밀이라 로그에 남기지 않는다. */
export async function sendSlack(
	webhookUrl: string,
	payload: { text: string },
	fetcher: typeof fetch,
): Promise<boolean> {
	try {
		const res = await fetcher(webhookUrl, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(CONFIG.fetchTimeoutMs),
		});
		if (!res.ok) {
			console.error(`slack webhook failed: status ${res.status}`);
			return false;
		}
		return true;
	} catch {
		console.error("slack webhook request failed");
		return false;
	}
}
