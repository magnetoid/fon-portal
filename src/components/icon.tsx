const PATHS = {
  lock: "M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3",
  home: "M3 11 12 3l9 8M5 9v12h14V9M9 21v-8h6v8",
  layers: "m12 3 9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
  check: "M3 4h18v16H3zM8 12l3 3 5-6",
  sliders: "M3 7h9M18 7h3M3 17h3M12 17h9M15 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  inbox: "M3 12l3-8h12l3 8v8H3zM3 12h5l1 3h6l1-3h5",
  chat: "M4 4h16v12H11l-5 4v-4H4zM8 8.5h8M8 11.5h5",
  gear: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  brain: "M9 3a4 4 0 0 0-6 4 4 4 0 0 0-1 7 4 4 0 0 0 7 6M15 3a4 4 0 0 1 6 4 4 4 0 0 1 1 7 4 4 0 0 1-7 6M12 2v20M7 8l5 3 5-3M7 16l5-3 5 3",
  board: "M3 4h18v16H3zM9 4v16M15 4v16",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  table: "M3 4h18v16H3zM3 10h18M3 15h18M9 4v16",
  calendar: "M3 5h18v16H3zM3 10h18M8 2v5M16 2v5",
  timeline: "M3 3v18M7 6h9M7 12h12M7 18h6",
  page: "M6 2h8l5 5v15H6zM14 2v6h5",
  plus: "M12 4v16M4 12h16",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  close: "M5 5l14 14M19 5 5 19",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 23 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
