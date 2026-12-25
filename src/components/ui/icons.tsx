/** One line-icon family: 20px grid, 1.6 stroke. Decorative unless the control around it has a label. */
const paths = {
  plus: "M10 4v12M4 10h12",
  trash: "M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.7 9v4M11.3 9v4",
  download: "M10 3v9M6 8.5l4 4 4-4M4 16.5h12",
  print: "M6 7V3.5h8V7M6 14H4V7.5h12V14h-2M6 11.5h8v5H6z",
  check: "m4.5 10.5 3.5 3.5 7.5-8",
  close: "m5 5 10 10M15 5 5 15",
  menu: "M3.5 6h13M3.5 10h13M3.5 14h13",
  search: "M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM13 13l3.5 3.5",
  chevron: "m5.5 8 4.5 4.5L14.5 8",
  alert: "M10 6.5v4.5M10 13.5v.1M10 2.8l7.6 13.7H2.4z",
  copy: "M7.5 7.5h9v9h-9zM12.5 7.5v-4h-9v9h4",
  swap: "M4 7h11l-3-3M16 13H5l3 3",
  chart: "M3.5 16.5v-6M8 16.5v-11M12.5 16.5V9M17 16.5v-13",
  invoice: "M5 2.8h10v14.4l-1.7-1.3-1.6 1.3-1.7-1.3-1.7 1.3-1.6-1.3L5 17.2zM7.8 6.6h4.4M7.8 9.8h4.4",
  shop: "M3.4 8 5 3.5h10L16.6 8M4.6 10.4v6.1h10.8v-6.1M3.4 8a2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.4 0M8.4 16.5v-3.9h3.2v3.9",
  card: "M2.8 5h14.4v10H2.8zM2.8 8.4h14.4M5.6 12.1h3",
  sliders: "M3.5 6.2h6.7M14 6.2h2.5M12.1 4.3v3.8M3.5 13.8H6M9.9 13.8h6.6M8 11.9v3.8",
  shield: "m10 2.8 6 2.2v4.6c0 3.7-2.5 6.2-6 7.6-3.5-1.4-6-3.9-6-7.6V5zM7.4 9.9l1.9 1.9 3.3-3.6",
  users: "M7.5 9.6a2.8 2.8 0 1 0 0-5.7 2.8 2.8 0 0 0 0 5.7ZM2.5 16.2c.3-2.8 2.2-4.4 5-4.4s4.7 1.6 5 4.4M13 4.2a2.7 2.7 0 0 1 0 5.2M14.6 12c1.7.5 2.7 1.9 2.9 4.2",
  clock: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.2v4l2.7 1.6",
  loop: "M4 8.8a6.2 6.2 0 0 1 10.8-2.6l1.7 1.9M16.5 4.2v3.9h-3.9M16 11.2a6.2 6.2 0 0 1-10.8 2.6l-1.7-1.9M3.5 15.8v-3.9h3.9",
  tag: "M3 9.2V3.4h5.8l8 8-5.8 5.8zM6.5 6.9v.1",
  stamp: "M7.5 10.5c0-2-1.2-2.7-1.2-4.6a3.7 3.7 0 0 1 7.4 0c0 1.9-1.2 2.6-1.2 4.6M4 10.7h12v3.1H4zM5 16.8h10",
  up: "M10 16V4.5M5 9.2l5-4.9 5 4.9",
  down: "M10 4v11.5M5 10.8l5 4.9 5-4.9",
  more: "M4.5 10v.1M10 10v.1M15.5 10v.1",
  mail: "M3 5h14v10H3zM3.4 5.6l6.6 5.2 6.6-5.2",
  truck: "M2.5 5.5h9v8h-9zM11.5 8.5h3.2l2.8 2.6v2.4h-6M5.5 15.3a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6ZM14 15.3a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6Z",
  linkedin: "M3 3h14v14H3zM6.6 9.2v4.6M6.6 6.4v.1M9.8 13.8V9.2M9.8 11.4c0-1.4.8-2.2 2-2.2s1.9.8 1.9 2.2v2.4",
  // The GitHub mark as Lucide draws it (ISC licence), on this grid.
  github: "M12.5 18.33v-3.33a4 4 0 0 0 -0.83 -2.92c2.5 0 5 -1.67 5 -4.58 0.07 -1.04 -0.23 -2.07 -0.83 -2.92 0.23 -0.96 0.23 -1.96 0 -2.92 0 0 -0.83 0 -2.5 1.25 -2.2 -0.42 -4.47 -0.42 -6.67 0C5 1.67 4.17 1.67 4.17 1.67c-0.25 0.96 -0.25 1.96 0 2.92A4.5 4.5 0 0 0 3.33 7.5c0 2.92 2.5 4.58 5 4.58 -0.33 0.41 -0.57 0.88 -0.71 1.38 -0.14 0.5 -0.18 1.03 -0.13 1.54v3.33M7.5 15c-3.76 1.67 -4.17 -1.67 -5.83 -1.67",
  code: "m6.5 6-4 4 4 4M13.5 6l4 4-4 4M11.3 4.5l-2.6 11",
  external: "M7 5.5h7.5V13M14.2 5.8 5.5 14.5",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={paths[name]} />
    </svg>
  );
}
