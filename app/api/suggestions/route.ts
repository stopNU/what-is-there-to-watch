import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getEntries } from "@/lib/kv";
import type {
  EntryType,
  ListTab,
  Suggestion,
  SuggestionTypeFilter,
  WatchEntry,
} from "@/lib/types";

// Claude plus a handful of OMDB lookups can take a while.
export const maxDuration = 60;

const MAX_SUGGESTIONS = 8;

const SuggestionsSchema = z.object({
  suggestions: z.array(
    z.object({
      title: z.string(),
      year: z.number().int(),
      type: z.enum(["movie", "series"]),
      reason: z.string(),
      similarTo: z.array(z.string()),
    })
  ),
});

const LIST_LABELS: Record<ListTab, string> = {
  man: "The Man's list",
  woman: "The Woman's list",
  shared: "the shared list (things they watch together)",
};

const client = new Anthropic();

function normalize(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function imdbId(url?: string) {
  return url?.match(/title\/(tt\d+)/)?.[1];
}

function describe(entry: WatchEntry) {
  const parts = [`${entry.name} (${entry.type})`];
  if (entry.imdbRating != null) parts.push(`IMDB ${entry.imdbRating.toFixed(1)}`);
  if (entry.platforms?.length) parts.push(entry.platforms.join("/"));
  return `- ${parts.join(", ")}`;
}

interface OmdbResult {
  imdbID: string;
  Poster?: string;
  imdbRating?: string;
}

async function lookupOmdb(
  title: string,
  year: number,
  type: EntryType
): Promise<OmdbResult | null> {
  const apiKey = process.env.OMDB_API_KEY;
  if (!apiKey) return null;

  const query = async (withYear: boolean) => {
    const params = new URLSearchParams({ t: title, type, apikey: apiKey });
    if (withYear) params.set("y", String(year));
    const res = await fetch(`https://www.omdbapi.com/?${params}`);
    const data = await res.json();
    return data.Response === "True" ? (data as OmdbResult) : null;
  };

  try {
    // Series "year" is ambiguous (start year vs. a later season), so retry without it.
    return (await query(true)) ?? (await query(false));
  } catch (err) {
    console.error(`OMDB lookup failed for "${title}":`, err);
    return null;
  }
}

export async function POST(request: Request) {
  let body: { list?: ListTab; type?: SuggestionTypeFilter; exclude?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const list: ListTab = body.list ?? "shared";
  const typeFilter: SuggestionTypeFilter = body.type ?? "all";
  const alreadyShown = (body.exclude ?? []).slice(0, 100);

  let entries: WatchEntry[];
  try {
    entries = await getEntries();
  } catch (err) {
    console.error("suggestions: failed to load entries:", err);
    return NextResponse.json({ error: "Failed to load watchlist" }, { status: 500 });
  }

  // Base the taste profile on the chosen list; fall back to everything if it's empty.
  const listEntries = entries.filter((e) => e.list === list);
  const basis = listEntries.length > 0 ? listEntries : entries;
  if (basis.length === 0) {
    return NextResponse.json(
      { error: "Add a few titles to your watchlist first, then I can suggest similar ones." },
      { status: 400 }
    );
  }

  const whose = listEntries.length > 0 ? LIST_LABELS[list] : "all of their lists combined";
  const wanted =
    typeFilter === "movie" ? "movies only" : typeFilter === "series" ? "TV series only" : "a mix of movies and TV series";
  const otherTitles = entries.filter((e) => !basis.includes(e)).map((e) => e.name);

  const prompt = [
    `A couple keeps a shared "what to watch" app. Below is ${whose}: titles they have saved because they want to watch them or liked them.`,
    "",
    basis.map(describe).join("\n"),
    "",
    `Suggest ${MAX_SUGGESTIONS + 2} other titles they are likely to enjoy: ${wanted}.`,
    "Look for the common threads (genres, tone, themes, pacing, era, creators) and pick titles that match them, mixing well-known picks with a few lesser-known gems.",
    "Only suggest real, released titles, and give the original release year (first-season year for series).",
    "For each, write one or two sentences on why it fits their taste, and list which saved titles it is most similar to (use the names exactly as written above).",
    "",
    "Do not suggest anything already saved:",
    [...basis.map((e) => e.name), ...otherTitles].map((t) => `- ${t}`).join("\n"),
    ...(alreadyShown.length > 0
      ? ["", "They have also already seen these suggestions, so pick different ones:", alreadyShown.map((t) => `- ${t}`).join("\n")]
      : []),
  ].join("\n");

  let raw: z.infer<typeof SuggestionsSchema>["suggestions"];
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: betaZodOutputFormat(SuggestionsSchema),
      },
      messages: [{ role: "user", content: prompt }],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      console.error("suggestions: no usable output, stop_reason =", response.stop_reason);
      return NextResponse.json({ error: "Couldn't come up with suggestions right now. Try again." }, { status: 502 });
    }
    raw = response.parsed_output.suggestions;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("suggestions: Anthropic authentication failed - check ANTHROPIC_API_KEY");
      return NextResponse.json({ error: "Suggestions aren't configured (missing or invalid API key)." }, { status: 500 });
    } else if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Too many requests - try again in a minute." }, { status: 429 });
    } else if (err instanceof Anthropic.APIError) {
      console.error(`suggestions: Anthropic API error ${err.status}:`, err.message);
    } else {
      console.error("suggestions: request failed:", err);
    }
    return NextResponse.json({ error: "Failed to get suggestions" }, { status: 502 });
  }

  const savedNames = new Set(entries.map((e) => normalize(e.name)));
  const savedIds = new Set(entries.map((e) => imdbId(e.imdbUrl)).filter(Boolean));
  const shown = new Set(alreadyShown.map(normalize));

  const candidates = raw.filter(
    (s) =>
      (typeFilter === "all" || s.type === typeFilter) &&
      !savedNames.has(normalize(s.title)) &&
      !shown.has(normalize(s.title))
  );

  const enriched = await Promise.all(
    candidates.map(async (s): Promise<Suggestion | null> => {
      const omdb = await lookupOmdb(s.title, s.year, s.type);
      if (omdb && savedIds.has(omdb.imdbID)) return null;
      const rating = omdb?.imdbRating && omdb.imdbRating !== "N/A" ? parseFloat(omdb.imdbRating) : undefined;
      return {
        title: s.title,
        year: s.year,
        type: s.type,
        reason: s.reason,
        similarTo: s.similarTo,
        imdbUrl: omdb ? `https://www.imdb.com/title/${omdb.imdbID}/` : undefined,
        posterUrl: omdb?.Poster && omdb.Poster !== "N/A" ? omdb.Poster : undefined,
        imdbRating: Number.isNaN(rating) ? undefined : rating,
      };
    })
  );

  const suggestions = enriched.filter((s): s is Suggestion => s !== null).slice(0, MAX_SUGGESTIONS);
  return NextResponse.json({ suggestions, basedOn: listEntries.length > 0 ? list : "all" });
}
