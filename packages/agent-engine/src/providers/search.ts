import type { SearchProvider, SearchResultItem } from "./types";

/**
 * Tavico-compatible search via the Tavily API.
 * Activate with SEARCH_PROVIDER=tavily and TAVILY_API_KEY.
 */
export class TavilySearchProvider implements SearchProvider {
  readonly name = "tavily";

  constructor(private readonly apiKey: string) {}

  async search(query: string, maxResults = 5): Promise<SearchResultItem[]> {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: this.apiKey,
        query,
        max_results: maxResults,
        include_answer: false,
      }),
    });

    if (!res.ok) {
      throw new Error(`Tavily search failed: ${res.status}`);
    }

    const data = (await res.json()) as {
      results?: {
        title?: string;
        url?: string;
        content?: string;
        published_date?: string;
      }[];
    };

    return (data.results ?? [])
      .filter((r) => r.url)
      .map((r) => ({
        title: r.title ?? r.url!,
        url: r.url!,
        excerpt: r.content?.slice(0, 500),
        publishedAt: r.published_date,
        sourceType: "web",
      }));
  }
}

/**
 * Fallback when no search API key is configured.
 * Returns no results — agents must not fabricate sources.
 */
export class NullSearchProvider implements SearchProvider {
  readonly name = "none";
  async search(): Promise<SearchResultItem[]> {
    return [];
  }
}
