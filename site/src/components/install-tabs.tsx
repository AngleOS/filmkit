"use client";

import { type KeyboardEvent, useRef, useState } from "react";
import { CopyCommand } from "./copy-command";

export type InstallPath = {
  id: string;
  tab: string;
  command: string;
  notes: string[];
  multiline?: boolean;
};

// The ways in, as WAI-ARIA tabs: your agent first (it does everything), then npx, then one line per OS.
// Built directly instead of pulling Radix Tabs into the bundle for four static buttons below the fold.
export function InstallTabs({ paths }: { paths: InstallPath[] }) {
  const [activeId, setActiveId] = useState(paths[0]?.id ?? "");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function selectByIndex(index: number) {
    const target = paths[index];
    if (!target) return;
    setActiveId(target.id);
    tabRefs.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectByIndex((index + 1) % paths.length);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectByIndex((index - 1 + paths.length) % paths.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectByIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectByIndex(paths.length - 1);
    }
  }

  const active = paths.find((p) => p.id === activeId) ?? paths[0];

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="How to install" className="tab-list">
        {paths.map((p, index) => {
          const selected = p.id === active?.id;
          return (
            <button
              key={p.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`install-tab-${p.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`install-panel-${p.id}`}
              tabIndex={selected ? 0 : -1}
              data-state={selected ? "active" : "inactive"}
              onClick={() => setActiveId(p.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className="tab-trigger"
            >
              {p.tab}
            </button>
          );
        })}
      </div>
      {active && (
        <div
          id={`install-panel-${active.id}`}
          role="tabpanel"
          aria-labelledby={`install-tab-${active.id}`}
          className="flex flex-col gap-4"
        >
          <CopyCommand
            command={active.command}
            label={`${active.tab} command`}
            multiline={active.multiline}
          />
          <ul className="grid grid-cols-1 gap-x-8 gap-y-2.5 text-[15px] leading-relaxed text-muted sm:grid-cols-2">
            {active.notes.map((n) => (
              <li key={n} className="flex gap-3">
                <span aria-hidden="true" className="mt-[0.7em] h-px w-3 shrink-0 bg-pear" />
                <span>{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
