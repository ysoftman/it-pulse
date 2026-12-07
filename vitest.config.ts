import { readFileSync, writeFileSync } from "node:fs";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { configDefaults, defineConfig } from "vitest/config";

// 테스트 워커에는 ai 바인딩을 주지 않는다. 있으면 플러그인이 원격 세션을 열려 한다.
const testConfig = ".wrangler.vitest.json";
const { ai: _ai, ...wrangler } = JSON.parse(
	readFileSync("./wrangler.jsonc", "utf8"),
);
writeFileSync(testConfig, JSON.stringify(wrangler));

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			wrangler: { configPath: `./${testConfig}` },
			remoteBindings: false,
			miniflare: {
				bindings: { TEST_MIGRATIONS: await readD1Migrations("./migrations") },
			},
		})),
	],
	test: {
		setupFiles: ["./test/setup.ts"],
		exclude: [...configDefaults.exclude, ".superpowers/**"],
	},
});
