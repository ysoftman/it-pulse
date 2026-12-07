import { expect, it } from "vitest";
import {
	formatKst,
	formatKstLong,
	kindOfRun,
	latestRegularSlot,
} from "../src/time";
import { H, T0 } from "./helpers";

it("decides the run kind from the scheduled minute", () => {
	expect(kindOfRun(Date.UTC(2026, 11, 7, 23, 50))).toBe("collect");
	expect(kindOfRun(Date.UTC(2026, 11, 8, 5, 50))).toBe("collect");
	expect(kindOfRun(Date.UTC(2026, 11, 8, 0, 0))).toBe("digest");
	expect(kindOfRun(Date.UTC(2026, 11, 8, 6, 0))).toBe("digest");
});

it("finds the latest 00:00 or 06:00 UTC slot", () => {
	expect(latestRegularSlot(T0)).toBe(T0);
	expect(latestRegularSlot(T0 + 3 * H)).toBe(T0);
	expect(latestRegularSlot(T0 + 6 * H)).toBe(T0 + 6 * H);
	expect(latestRegularSlot(T0 + 23 * H)).toBe(T0 + 6 * H);
	expect(latestRegularSlot(T0 - 1)).toBe(T0 - 18 * H);
});

it("formats epoch seconds in KST", () => {
	expect(formatKst(T0)).toBe("12/8 (화) 09:00");
	expect(formatKst(T0 + 6 * H)).toBe("12/8 (화) 15:00");
	expect(formatKst(T0 + 16 * H)).toBe("12/9 (수) 01:00");
});

it("formats a slot in long Korean form", () => {
	expect(formatKstLong(T0)).toBe("12월 8일 화요일 오전 9시");
	expect(formatKstLong(T0 + 6 * H)).toBe("12월 8일 화요일 오후 3시");
	expect(formatKstLong(T0 + 3 * H)).toBe("12월 8일 화요일 오후 12시");
	expect(formatKstLong(T0 + 15 * H)).toBe("12월 9일 수요일 오전 12시");
	expect(formatKstLong(T0 + 16 * H)).toBe("12월 9일 수요일 오전 1시");
	expect(formatKstLong(T0 + 30 * 60)).toBe("12월 8일 화요일 오전 9시 30분");
});
