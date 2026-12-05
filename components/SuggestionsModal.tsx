"use client";

import { useState } from "react";
import Image from "next/image";
import type { ListTab, Suggestion, SuggestionTypeFilter } from "@/lib/types";

interface Props {
  activeList: ListTab;
  listLabel: string;
  addedTitles: Set<string>;
  onAdd: (suggestion: Suggestion) => void;
  onClose: () => void;
}

const TYPE_OPTIONS: { id: SuggestionTypeFilter; label: string }[] = [
  { id: "all", label: "Both" },
  { id: "series", label: "Series" },
  { id: "movie", label: "Movies" },
];

export default function SuggestionsModal({ activeList, listLabel, addedTitles, onAdd, onClose }: Props) {
  const [type, setType] = useState<SuggestionTypeFilter>("all");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [basedOnAll, setBasedOnAll] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(more: boolean) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ list: activeList, type, exclude: more ? seen : [] }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      const next: Suggestion[] = data.suggestions ?? [];
      setSuggestions(next);
      setBasedOnAll(data.basedOn === "all");
      setSeen((prev) => (more ? [...prev, ...next.map((s) => s.title)] : next.map((s) => s.title)));
      if (next.length === 0) setError("No new suggestions this time. Try again or change the type.");
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-gray-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-gray-800 p-6 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white">Suggestions</h2>
              <p className="mt-1 text-sm text-gray-400">
                Based on {basedOnAll ? "all your lists (this one is empty)" : `the ${listLabel} list`}
              </p>
            </div>
            <button onClick={onClose} className="text-2xl leading-none text-gray-500 hover:text-white" title="Close">
              ×
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg bg-gray-800 p-1">
              {TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setType(opt.id)}
                  disabled={loading}
                  className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                    type === opt.id ? "bg-gray-950 text-white shadow" : "text-gray-400 hover:text-gray-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => load(false)}
              disabled={loading}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
            >
              {loading ? "Thinking…" : suggestions.length > 0 ? "New suggestions" : "Get suggestions"}
            </button>
            {suggestions.length > 0 && !loading && (
              <button
                onClick={() => load(true)}
                className="rounded-lg bg-gray-700 px-4 py-1.5 text-sm font-medium text-gray-200 hover:bg-gray-600 transition-colors"
                title="Show different titles than the ones already suggested"
              >
                Show me others
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 pt-4">
          {loading ? (
            <div className="py-16 text-center text-gray-500">Looking at what you like…</div>
          ) : error ? (
            <div className="py-16 text-center text-gray-400">{error}</div>
          ) : suggestions.length === 0 ? (
            <div className="py-16 text-center text-gray-500">
              Pick movies, series or both, then hit &ldquo;Get suggestions&rdquo;.
            </div>
          ) : (
            <ul className="space-y-2">
              {suggestions.map((s) => {
                const added = addedTitles.has(s.title.toLowerCase());
                return (
                  <li key={`${s.title}-${s.year}`} className="flex items-start gap-3 rounded-xl bg-gray-800 p-3">
                    <div className="shrink-0">
                      {s.posterUrl ? (
                        <Image
                          src={s.posterUrl}
                          alt={s.title}
                          width={56}
                          height={84}
                          className="rounded-md object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="flex h-[84px] w-[56px] items-center justify-center rounded-md bg-gray-700 text-xl text-gray-500">
                          ?
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {s.imdbUrl ? (
                          <a
                            href={s.imdbUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-white hover:text-yellow-400 transition-colors"
                          >
                            {s.title}
                          </a>
                        ) : (
                          <span className="font-semibold text-white">{s.title}</span>
                        )}
                        {s.year && <span className="text-sm text-gray-500">{s.year}</span>}
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                            s.type === "series" ? "bg-blue-900/60 text-blue-300" : "bg-purple-900/60 text-purple-300"
                          }`}
                        >
                          {s.type === "series" ? "Series" : "Movie"}
                        </span>
                        {s.imdbRating != null && (
                          <span className="flex items-center gap-1 text-sm text-gray-400">
                            <span className="text-yellow-400">★</span>
                            {s.imdbRating.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-gray-300">{s.reason}</p>
                      {s.similarTo.length > 0 && (
                        <p className="mt-1 text-xs text-gray-500">Similar to {s.similarTo.join(", ")}</p>
                      )}
                    </div>
                    <button
                      onClick={() => onAdd(s)}
                      disabled={added}
                      className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1 text-sm font-medium text-white hover:bg-indigo-500 disabled:bg-emerald-800 disabled:text-emerald-200 transition-colors"
                    >
                      {added ? "Added ✓" : "+ Add"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
