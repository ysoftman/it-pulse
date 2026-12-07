const KST_OFFSET_SECONDS = 9 * 3600;
const DAY = 86400;
const SECOND_SLOT_OFFSET = 6 * 3600;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 예약된 UTC 분이 0이면 다이제스트, 아니면 수집. Cron 문자열 대신 분으로 가른다. */
export function kindOfRun(scheduledTimeMs: number): "collect" | "digest" {
	return new Date(scheduledTimeMs).getUTCMinutes() === 0 ? "digest" : "collect";
}

/** now 이하에서 가장 최근의 00:00 또는 06:00 UTC (epoch 초). */
export function latestRegularSlot(nowSec: number): number {
	const dayStart = Math.floor(nowSec / DAY) * DAY;
	return nowSec - dayStart >= SECOND_SLOT_OFFSET
		? dayStart + SECOND_SLOT_OFFSET
		: dayStart;
}

/** 정리 회차의 KST 시각들. 회차 시각을 바꾸면 안내 문구도 함께 바뀐다. */
export function slotTimesKst(): string[] {
	return [0, SECOND_SLOT_OFFSET].map((offset) => {
		const sec = (offset + KST_OFFSET_SECONDS) % DAY;
		const hh = String(Math.floor(sec / 3600)).padStart(2, "0");
		const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
		return `${hh}:${mm}`;
	});
}

/** "12/8 (화) 09:00" 형식의 KST 시각. */
export function formatKst(epochSec: number): string {
	const d = new Date((epochSec + KST_OFFSET_SECONDS) * 1000);
	const hh = String(d.getUTCHours()).padStart(2, "0");
	const mm = String(d.getUTCMinutes()).padStart(2, "0");
	return `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${WEEKDAYS[d.getUTCDay()]}) ${hh}:${mm}`;
}
