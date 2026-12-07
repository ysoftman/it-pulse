import { CONFIG } from "../config";
import type { ParserKind, RawItem, Source } from "../types";
import { parseFeed } from "./feed";
import { parseGeekNews, parseGithubTrending } from "./html";
import { parseDevto, parseHn, parseLobsters } from "./json";
import { readCapped } from "./read";

export type Parser = (res: Response, source: Source) => Promise<RawItem[]>;

const feed: Parser = async (res, source) =>
	parseFeed(
		await readCapped(res, source.maxBytes ?? CONFIG.maxBytes),
		CONFIG.maxItemsPerSource,
	);

const json =
	(parse: (text: string) => RawItem[]): Parser =>
	async (res) =>
		parse(await readCapped(res, CONFIG.jsonMaxBytes));

export const PARSERS: Record<ParserKind, Parser> = {
	feed,
	releases: feed,
	hn: json(parseHn),
	lobsters: json(parseLobsters),
	devto: json(parseDevto),
	"github-trending": (res) => parseGithubTrending(res),
	geeknews: (res) => parseGeekNews(res),
};
