import { CONFIG } from "./config";
import { formatSourceRef } from "./format";
import { formatKst, slotTimesKst } from "./time";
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

const WEBHOOK_PATTERN =
	/^https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+$/;

/** 슬랙 Incoming Webhook 주소인지 본다. 다른 호스트로는 요청을 보내지 않으려고 형식을 좁게 잡는다. */
export function isSlackWebhook(url: string): boolean {
	return url.length <= 200 && WEBHOOK_PATTERN.test(url);
}

/** 페이지에서 등록한 채널에 보내는 확인 메시지. 슬랙이 받으면 주소가 맞는 것이다. */
export function welcomeMessage(pageUrl: string): { text: string } {
	return {
		text: [
			"*it-pulse 구독을 시작했습니다*",
			`하루 두 번(${slotTimesKst().join(", ")} KST) 뽑힌 IT 소식 ${CONFIG.topN}개를 이 채널로 보냅니다.`,
			`해지: ${pageUrl}#slack`,
		].join("\n"),
	};
}

/**
 * sent: 받음. gone: 웹훅이 지워졌거나 채널이 보관되어 다시 보내도 안 된다(403, 404, 410).
 * failed: 그 밖의 실패. 다음에는 될 수 있다.
 */
export type SendResult = "sent" | "gone" | "failed";

const GONE_STATUSES = new Set([403, 404, 410]);

/** 던지지 않는다. 웹훅 주소는 비밀이라 로그에 남기지 않는다. */
export async function sendSlack(
	webhookUrl: string,
	payload: { text: string },
	fetcher: typeof fetch,
): Promise<SendResult> {
	try {
		const res = await fetcher(webhookUrl, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(CONFIG.fetchTimeoutMs),
		});
		if (!res.ok) {
			console.error(`slack webhook failed: status ${res.status}`);
			return GONE_STATUSES.has(res.status) ? "gone" : "failed";
		}
		return "sent";
	} catch {
		console.error("slack webhook request failed");
		return "failed";
	}
}
