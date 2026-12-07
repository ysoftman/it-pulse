const DROP_PARAMS = new Set(["ref", "fbclid", "gclid"]);

function videoId(host: string, url: URL): string | null {
	if (host === "youtu.be") return url.pathname.split("/")[1] || null;
	if (host !== "youtube.com" && host !== "m.youtube.com") return null;
	if (url.pathname === "/watch") return url.searchParams.get("v") || null;
	const m = /^\/shorts\/([^/]+)/.exec(url.pathname);
	return m?.[1] ?? null;
}

/** 같은 글을 소스가 달라도 같은 키로 묶기 위해 URL을 정규화한다. */
export function storyKey(raw: string): string {
	const input = raw.trim();
	let url: URL;
	try {
		url = new URL(input);
	} catch {
		return input;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return input;

	const host = url.hostname.toLowerCase().replace(/^www\./, "");
	const id = videoId(host, url);
	if (id) return `youtube:${id}`;

	const path = url.pathname.replace(/\/+$/, "");
	if (host === "github.com") {
		const parts = path.split("/").filter(Boolean);
		if (parts.length === 2) return `github:${parts.join("/").toLowerCase()}`;
	}

	const params = [...url.searchParams.entries()]
		.filter(([k]) => !k.startsWith("utm_") && !DROP_PARAMS.has(k))
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	const query = params.length
		? `?${params.map(([k, v]) => `${k}=${v}`).join("&")}`
		: "";
	return `${host}${path}${query}`;
}
