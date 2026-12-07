const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

export function decodeEntities(s: string): string {
	return s.replace(
		/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g,
		(whole, hex?: string, dec?: string, name?: string) => {
			if (name !== undefined) return NAMED_ENTITIES[name] ?? whole;
			const code = hex !== undefined ? Number.parseInt(hex, 16) : Number(dec);
			return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
		},
	);
}

/** 공백을 한 칸으로 줄이고, max를 넘으면 max - 1글자에서 자르고 …를 붙인다. */
export function clip(s: string, max: number): string {
	const text = s.replace(/\s+/g, " ").trim();
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function plainText(html: string, max: number): string {
	return clip(decodeEntities(html).replace(/<[^>]*>/g, " "), max);
}

export function escapeHtml(s: string): string {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}
