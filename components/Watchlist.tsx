"use client";

import { useState, useEffect } from "react";
import AddEntryModal from "./AddEntryModal";
import EntryCard from "./EntryCard";
import PlatformFilter from "./PlatformFilter";
import DeleteConfirmModal from "./DeleteConfirmModal";
import SuggestionsModal from "./SuggestionsModal";
import type { WatchEntry, ListTab, Platform, Suggestion } from "@/lib/types";

// Suggestions are turned off for now. Set to true to turn the ✨ Suggest button back on.
const SUGGESTIONS_ENABLED = false;

const TABS: { id: ListTab; label: string }[] = [
  { id: "man", label: "The Man" },
  { id: "woman", label: "The Woman" },
  { id: "shared", label: "Shared" },
];

export default function Watchlist() {
  const [entries, setEntries] = useState<WatchEntry[]>([]);
  const [activeTab, setActiveTab] = useState<ListTab>("shared");
  const [showModal, setShowModal] = useState(false);
  const [editEntry, setEditEntry] = useState<WatchEntry | undefined>();
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [prefill, setPrefill] = useState<Partial<Omit<WatchEntry, "id" | "addedAt">> | undefined>();
  const [deleteEntry, setDeleteEntry] = useState<WatchEntry | undefined>();
  const [filterPlatform, setFilterPlatform] = useState<Platform | "all">("all");
  const [loading, setLoading] = useState(true);
  const [refetchingId, setRefetchingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/entries")
      .then((r) => r.json())
      .then((data) => {
        setEntries(data);
        setLoading(false);
      });
  }, []);

  async function handleAdd(entry: Omit<WatchEntry, "id" | "addedAt">) {
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    });
    const newEntry: WatchEntry = await res.json();
    setEntries((prev) => [...prev, newEntry]);
  }

  async function handleEdit(updated: WatchEntry) {
    await fetch("/api/entries", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }

  async function handleRefetch(entry: WatchEntry) {
    if (!entry.imdbUrl || refetchingId) return;
    setRefetchingId(entry.id);
    try {
      const res = await fetch(`/api/fetch-poster?imdbUrl=${encodeURIComponent(entry.imdbUrl)}`);
      const data = await res.json();
      const updated: WatchEntry = {
        ...entry,
        posterUrl: data.posterUrl ?? entry.posterUrl,
        imdbRating: data.imdbRating ?? entry.imdbRating,
      };
      await handleEdit(updated);
    } finally {
      setRefetchingId(null);
    }
  }

  function handleAddSuggestion(s: Suggestion) {
    setPrefill({ name: s.title, type: s.type, imdbUrl: s.imdbUrl, list: activeTab });
  }

  async function handleDelete(id: string) {
    await fetch("/api/entries", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setDeleteEntry(undefined);
  }

  const filtered = entries.filter((e) => {
    if (e.list !== activeTab) return false;
    if (filterPlatform !== "all" && !e.platforms?.includes(filterPlatform)) return false;
    return true;
  });

  const series = filtered.filter((e) => e.type === "series");
  const movies = filtered.filter((e) => e.type === "movie");

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="mx-auto max-w-5xl px-4 py-8">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">
            What is there to watch?
          </h1>
          <div className="flex gap-2">
            <button
              onClick={() => setShowSuggestions(true)}
              disabled={!SUGGESTIONS_ENABLED}
              className="rounded-xl bg-gray-800 px-4 py-2 text-sm font-medium text-gray-200 hover:bg-gray-700 transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-gray-800"
              title={SUGGESTIONS_ENABLED ? "Get movie and series suggestions based on this list" : "Suggestions are coming soon"}
            >
              ✨ Suggest
            </button>
            <button
              onClick={() => setShowModal(true)}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 transition-colors"
            >
              + Add
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-6 flex rounded-xl bg-gray-800 p-1">
          {TABS.map((tab) => {
            const count = entries.filter((e) => e.list === tab.id).length;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? "bg-gray-950 text-white shadow"
                    : "text-gray-400 hover:text-gray-200"
                }`}
              >
                {tab.label}
                {count > 0 && (
                  <span className="ml-1.5 text-xs opacity-60">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="mb-5">
          <PlatformFilter value={filterPlatform} onChange={setFilterPlatform} />
        </div>

        {/* List */}
        {loading ? (
          <div className="py-16 text-center text-gray-500">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-gray-500">
            {entries.filter((e) => e.list === activeTab).length === 0
              ? "Nothing here yet. Add something to watch!"
              : "No entries match the current filters."}
          </div>
        ) : (
          <div className="@container space-y-8">
            {series.length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-gray-500">
                  Series <span className="ml-1 opacity-60">{series.length}</span>
                </h2>
                <div className="grid grid-cols-1 @lg:grid-cols-2 gap-2">
                  {series.map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      onEdit={setEditEntry}
                      onDelete={setDeleteEntry}
                      onRefetch={handleRefetch}
                      refetching={refetchingId === entry.id}
                    />
                  ))}
                </div>
              </section>
            )}
            {movies.length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-gray-500">
                  Movies <span className="ml-1 opacity-60">{movies.length}</span>
                </h2>
                <div className="grid grid-cols-1 @lg:grid-cols-2 gap-2">
                  {movies.map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      onEdit={setEditEntry}
                      onDelete={setDeleteEntry}
                      onRefetch={handleRefetch}
                      refetching={refetchingId === entry.id}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {deleteEntry && (
        <DeleteConfirmModal
          name={deleteEntry.name}
          onConfirm={() => handleDelete(deleteEntry.id)}
          onCancel={() => setDeleteEntry(undefined)}
        />
      )}

      {SUGGESTIONS_ENABLED && showSuggestions && (
        <SuggestionsModal
          activeList={activeTab}
          listLabel={TABS.find((t) => t.id === activeTab)!.label}
          addedTitles={new Set(entries.map((e) => e.name.toLowerCase()))}
          onAdd={handleAddSuggestion}
          onClose={() => setShowSuggestions(false)}
        />
      )}

      {(showModal || editEntry || prefill) && (
        <AddEntryModal
          activeList={activeTab}
          editEntry={editEntry}
          prefill={prefill}
          onAdd={handleAdd}
          onEdit={handleEdit}
          onClose={() => { setShowModal(false); setEditEntry(undefined); setPrefill(undefined); }}
        />
      )}
    </div>
  );
}
