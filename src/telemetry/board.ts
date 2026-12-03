/** Board labels for telemetry. Kept zod-free so the content-script bundle stays small. */

export const KNOWN_BOARDS = [
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "icims",
  "smartrecruiters",
  "workable",
  "jobvite",
  "bamboohr",
  "dover",
  "rippling",
  "oracle",
  "successfactors",
  "taleo",
  "eightfold",
  "other",
] as const;
export type Board = (typeof KNOWN_BOARDS)[number];

const BOARD_PATTERNS: readonly [RegExp, Board][] = [
  [/greenhouse\.io$/, "greenhouse"],
  [/lever\.co$/, "lever"],
  [/ashbyhq\.com$/, "ashby"],
  [/myworkdayjobs\.com$/, "workday"],
  [/icims\.com$/, "icims"],
  [/smartrecruiters\.com$/, "smartrecruiters"],
  [/workable\.com$/, "workable"],
  [/jobvite\.com$/, "jobvite"],
  [/bamboohr\.com$/, "bamboohr"],
  [/dover\.com$/, "dover"],
  [/rippling-ats\.com$/, "rippling"],
  [/oraclecloud\.com$/, "oracle"],
  [/successfactors\.\w+$/, "successfactors"],
  [/taleo\.net$/, "taleo"],
  [/eightfold\.ai$/, "eightfold"],
];

/** Reduce a hostname to a board label; anything unknown is "other". Never returns the host. */
export function boardOf(hostname: string): Board {
  const h = hostname.toLowerCase();
  for (const [re, b] of BOARD_PATTERNS) if (re.test(h)) return b;
  return "other";
}
