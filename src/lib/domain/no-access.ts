/** Pages some people can't open: Home explains it instead of the person landing there with no reason. */
const NO_ACCESS_LABELS = {
  research: "Research",
  shipments: "Shipments",
  overview: "Overview",
  "ad-budget": "Ad budget",
  settings: "Settings",
  team: "Team",
  roles: "Roles & permissions",
} as const;

export type NoAccessArea = keyof typeof NO_ACCESS_LABELS;

export const noAccessPath = (area?: NoAccessArea) => (area ? `/dashboard?denied=${area}` : "/dashboard");

/** The page's name for the note, or null for anything we didn't write ourselves. */
export function noAccessLabel(raw: unknown): string | null {
  return typeof raw === "string" && Object.hasOwn(NO_ACCESS_LABELS, raw) ? NO_ACCESS_LABELS[raw as NoAccessArea] : null;
}
