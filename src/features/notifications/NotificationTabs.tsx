"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

const savedHash = "#saved-alerts";
const labels = ["Thông báo", "Tìm kiếm đang theo dõi"];

function replaceHash(hash: string) {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search + hash);
}

export function NotificationTabs({
  children,
  searches,
  selectedId,
}: {
  children: ReactNode;
  searches: ReactNode;
  selectedId?: number | null;
}) {
  const id = useId();
  const [showSearches, setShowSearches] = useState(false);

  useEffect(() => {
    function syncHash() {
      setShowSearches(window.location.hash === savedHash);
    }

    if (selectedId != null && window.location.hash === savedHash) {
      replaceHash("");
    }
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [selectedId]);

  function select(index: number) {
    const saved = index === 1;
    setShowSearches(saved);
    replaceHash(saved ? savedHash : "");
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="Trung tâm thông báo"
        className="flex gap-3 border-b border-[var(--color-border-subtle)] sm:gap-6"
      >
        {labels.map((label, index) => {
          const active = index === (showSearches ? 1 : 0);
          return (
            <button
              key={label}
              id={`${id}-tab-${index}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${id}-panel-${index}`}
              tabIndex={active ? 0 : -1}
              className="min-h-11 cursor-pointer border-b-2 border-transparent px-1 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-navy)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-primary)] aria-selected:border-[var(--color-brand-primary)] aria-selected:font-semibold aria-selected:text-[var(--color-navy)]"
              onClick={() => select(index)}
              onKeyDown={(event) => {
                let next: number;
                switch (event.key) {
                  case "ArrowLeft":
                  case "ArrowRight":
                    next = 1 - index;
                    break;
                  case "Home":
                    next = 0;
                    break;
                  case "End":
                    next = 1;
                    break;
                  default:
                    return;
                }
                event.preventDefault();
                select(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div
        id={`${id}-panel-0`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-0`}
        hidden={showSearches}
        tabIndex={0}
      >
        {children}
      </div>
      <div
        id={`${id}-panel-1`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-1`}
        hidden={!showSearches}
        tabIndex={0}
      >
        {searches}
      </div>
    </>
  );
}
