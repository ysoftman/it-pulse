/** 본문을 maxBytes까지만 읽어 글자로 푼다. 넘으면 스트림을 닫는다. */
export async function readCapped(
	res: Response,
	maxBytes: number,
): Promise<string> {
	if (!res.body) return "";
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (total < maxBytes) {
		const { done, value } = await reader.read();
		if (done) break;
		const room = maxBytes - total;
		const part = value.length > room ? value.subarray(0, room) : value;
		chunks.push(part);
		total += part.length;
	}
	if (total >= maxBytes) await reader.cancel();
	const bytes = new Uint8Array(total);
	let at = 0;
	for (const c of chunks) {
		bytes.set(c, at);
		at += c.length;
	}
	return new TextDecoder().decode(bytes);
}
