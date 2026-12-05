export type ListTab = "man" | "woman" | "shared";
export type EntryType = "series" | "movie";

export const PLATFORMS = [
  "Netflix",
  "HBO Max",
  "Disney+",
  "Amazon Prime",
  "Apple TV+",
  "Crunchyroll",
  "SkyShowtime",
  "Other",
] as const;

export type Platform = (typeof PLATFORMS)[number];

export interface WatchEntry {
  id: string;
  name: string;
  type: EntryType;
  season?: number;
  platforms: Platform[];
  imdbRating?: number;
  imdbUrl?: string;
  posterUrl?: string;
  list: ListTab;
  addedAt: string;
}

export type SuggestionTypeFilter = EntryType | "all";

export interface Suggestion {
  title: string;
  year?: number;
  type: EntryType;
  reason: string;
  similarTo: string[];
  imdbUrl?: string;
  posterUrl?: string;
  imdbRating?: number;
}
