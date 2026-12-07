import { collectSource } from "../src/collect/collect";
import { SOURCES } from "../src/sources";

let failed = 0;
for (const source of SOURCES) {
	try {
		const items = await collectSource(source, { fetch });
		console.log(`${source.id} ok ${items.length} ${items[0]?.title ?? ""}`);
	} catch (e) {
		failed++;
		console.log(
			`${source.id} FAIL ${e instanceof Error ? e.message : String(e)}`,
		);
	}
}
process.exit(failed > 0 ? 1 : 0);
