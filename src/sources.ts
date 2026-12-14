import type { Source } from "./types";

function release(id: string, name: string, repo: string): Source {
	return {
		id: `rel-${id}`,
		name,
		parser: "releases",
		category: "github",
		signal: "none",
		weight: 0.4,
		url: `https://github.com/${repo}/releases.atom`,
	};
}

function youtube(id: string, name: string, channelId: string): Source {
	return {
		id: `yt-${id}`,
		name,
		parser: "feed",
		category: "video",
		signal: "views",
		weight: 0.5,
		url: `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
	};
}

function media(id: string, name: string, url: string, weight: number): Source {
	return {
		id,
		name,
		parser: "feed",
		category: "media",
		signal: "none",
		weight,
		url,
	};
}

export const SOURCES: Source[] = [
	{
		id: "hn",
		name: "Hacker News",
		parser: "hn",
		category: "community",
		signal: "scored",
		weight: 1.0,
		url: "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30",
	},
	{
		id: "geeknews",
		name: "GeekNews",
		parser: "geeknews",
		category: "community",
		signal: "scored",
		weight: 0.9,
		url: "https://news.hada.io/",
	},
	{
		id: "lobsters",
		name: "Lobsters",
		parser: "lobsters",
		category: "community",
		signal: "scored",
		weight: 0.6,
		url: "https://lobste.rs/hottest.json",
	},
	{
		id: "devto",
		name: "dev.to",
		parser: "devto",
		category: "community",
		signal: "scored",
		weight: 0.4,
		url: "https://dev.to/api/articles?top=1&per_page=30",
	},
	{
		id: "producthunt",
		name: "Product Hunt",
		parser: "feed",
		category: "community",
		signal: "none",
		weight: 0.5,
		url: "https://www.producthunt.com/feed",
	},
	{
		id: "github-trending",
		name: "GitHub Trending",
		parser: "github-trending",
		category: "github",
		signal: "rank",
		weight: 0.9,
		url: "https://github.com/trending?since=daily",
	},
	{
		id: "terminaltrove",
		name: "Terminal Trove",
		parser: "feed",
		category: "github",
		signal: "none",
		weight: 0.4,
		url: "https://terminaltrove.com/new.xml",
	},
	media("techcrunch", "TechCrunch", "https://techcrunch.com/feed/", 0.6),
	media("theverge", "The Verge", "https://www.theverge.com/rss/index.xml", 0.6),
	media(
		"arstechnica",
		"Ars Technica",
		"https://feeds.arstechnica.com/arstechnica/index",
		0.6,
	),
	media("openai", "OpenAI", "https://openai.com/news/rss.xml", 0.6),
	media(
		"google-ai",
		"Google AI",
		"https://blog.google/technology/ai/rss/",
		0.6,
	),
	media(
		"huggingface",
		"Hugging Face",
		"https://huggingface.co/blog/feed.xml",
		0.6,
	),
	media(
		"deepmind",
		"Google DeepMind",
		"https://deepmind.google/blog/rss.xml",
		0.6,
	),
	media(
		"simonwillison",
		"Simon Willison",
		"https://simonwillison.net/atom/everything/",
		0.6,
	),
	media(
		"bleepingcomputer",
		"BleepingComputer",
		"https://www.bleepingcomputer.com/feed/",
		0.6,
	),
	media(
		"thehackernews",
		"The Hacker News",
		"https://feeds.feedburner.com/TheHackersNews",
		0.6,
	),
	media(
		"cloudflare-blog",
		"Cloudflare Blog",
		"https://blog.cloudflare.com/rss/",
		0.6,
	),
	media(
		"github-changelog",
		"GitHub Changelog",
		"https://github.blog/changelog/feed/",
		0.5,
	),
	media("elastic", "Elastic Blog", "https://www.elastic.co/blog/feed", 0.5),
	media("yozm", "요즘IT", "https://yozm.wishket.com/magazine/feed/", 0.5),
	media("zdnet-kr", "ZDNet Korea", "https://zdnet.co.kr/feed", 0.5),
	media("byline", "바이라인네트워크", "https://byline.network/feed/", 0.5),
	media("kakao", "카카오 기술 블로그", "https://tech.kakao.com/feed/", 0.5),
	media("naver-d2", "네이버 D2", "https://d2.naver.com/d2.atom", 0.5),
	media(
		"woowahan",
		"우아한형제들 기술 블로그",
		"https://techblog.woowahan.com/feed/",
		0.5,
	),
	media("toss", "토스 기술 블로그", "https://toss.tech/rss.xml", 0.5),
	media(
		"line",
		"LINE 기술 블로그",
		"https://techblog.lycorp.co.jp/ko/feed/index.xml",
		0.5,
	),
	media("daangn", "당근 기술 블로그", "https://medium.com/feed/daangn", 0.5),
	release("kubernetes", "Kubernetes", "kubernetes/kubernetes"),
	release("rust", "Rust", "rust-lang/rust"),
	release("node", "Node.js", "nodejs/node"),
	release("bun", "Bun", "oven-sh/bun"),
	release("deno", "Deno", "denoland/deno"),
	release("react", "React", "facebook/react"),
	release("nextjs", "Next.js", "vercel/next.js"),
	release("pytorch", "PyTorch", "pytorch/pytorch"),
	release("ollama", "Ollama", "ollama/ollama"),
	release("vscode", "VS Code", "microsoft/vscode"),
	release("typescript", "TypeScript", "microsoft/TypeScript"),
	youtube("fireship", "Fireship", "UCsBjURrPoezykLs9EqgamOA"),
	youtube("primetime", "ThePrimeTime", "UCUyeluBRhGPCW4rPe_UvBZQ"),
	youtube("twominutepapers", "Two Minute Papers", "UCbfYPyITQ-7l4upoX8nvctg"),
	youtube("aiexplained", "AI Explained", "UCNJ1Ymd5yFuUPtn21xtRbbw"),
	youtube("googledevs", "Google for Developers", "UC_x5XG1OV2P6uZZ5FSM9Ttw"),
	youtube("cloudflare", "Cloudflare Developers", "UC3QIolTSR29ba4_u15vtEUQ"),
	youtube("syntax", "Syntax", "UCyU5wkjgQYGRB0hIHMwm2Sg"),
	youtube("codingapple", "코딩애플", "UCSLrpBAzr-ROVGHQ5EmxnUg"),
	youtube("jocoding", "조코딩", "UCQNE2JmbasNYbjGAcuBiRRg"),
	youtube("unrealtech", "안될공학", "UCeN2YeJcBCRJoXgzF_OU3qw"),
	youtube("techbridge", "Tech Bridge", "UC895rbZX2iXLTDfji7W4PfA"),
];

export function sourceById(id: string): Source | undefined {
	return SOURCES.find((s) => s.id === id);
}
