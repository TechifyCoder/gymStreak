/**
 * Preview script for Forge pickHomeBadge() pure helper.
 *
 * Run with:
 *   ..\forge-api\node_modules\.bin\tsx.cmd scripts/preview-badges.ts
 */
import { pickHomeBadge } from "../src/badges/pickHomeBadge";

const cases = [
  {
    name: "no badges (gym, streak 0)",
    result: pickHomeBadge([], 0, "gym"),
  },
  {
    name: "one badge (gym, streak 3)",
    result: pickHomeBadge([{ milestone: 3, earnedDate: "2026-12-03" }], 3, "gym"),
  },
  {
    name: "many badges (gym, streak 32)",
    result: pickHomeBadge(
      [
        { milestone: 3, earnedDate: "2026-11-03" },
        { milestone: 7, earnedDate: "2026-11-07" },
        { milestone: 14, earnedDate: "2026-11-15" },
        { milestone: 30, earnedDate: "2026-12-05" },
      ],
      32,
      "gym",
    ),
  },
  {
    name: "streak between milestones (study, earned 3, streak 5)",
    result: pickHomeBadge([{ milestone: 3, earnedDate: "2026-12-10" }], 5, "study"),
  },
];

console.log("=== pickHomeBadge cases ===");
for (const c of cases) {
  console.log(`  - ${c.name}: ${JSON.stringify(c.result)}`);
}
