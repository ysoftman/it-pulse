import type { SourceRef } from "./types";

const trimZero = (s: string) => s.replace(/\.0$/, "");
const oneDecimal = (n: number) =>
	trimZero((Math.trunc(n * 10) / 10).toFixed(1));

/** 1,000 미만은 그대로, 그 위는 k, M. 소수 한 자리까지 버리고 .0은 뗀다. */
export function compact(n: number): string {
	if (n < 1000) return String(n);
	if (n < 1_000_000) return `${oneDecimal(n / 1000)}k`;
	return `${oneDecimal(n / 1_000_000)}M`;
}

/** 1만 미만은 쉼표 숫자, 1만 이상은 만(소수 없이 버림), 1억 이상은 억(소수 한 자리 반올림). */
export function compactKo(n: number): string {
	if (n < 10_000) return n.toLocaleString("en-US");
	if (n < 100_000_000) return `${Math.floor(n / 10_000)}만`;
	return `${trimZero((Math.round(n / 10_000_000) / 10).toFixed(1))}억`;
}

export function formatSourceRef(ref: SourceRef): string {
	const { name, signal, score, comments, rank } = ref;
	if (signal === "scored" && score !== null) {
		return `${name} ${score}점${comments !== null ? ` · 댓글 ${comments}` : ""}`;
	}
	if (signal === "rank" && rank !== null) {
		return `${name} ${rank}위${score !== null ? ` · 오늘 ★${compact(score)}` : ""}`;
	}
	if (signal === "views" && score !== null) {
		return `${name} 조회 ${compactKo(score)} 회`;
	}
	return name;
}
