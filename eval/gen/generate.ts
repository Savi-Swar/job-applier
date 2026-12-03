/**
 * Write flows to <root>/<board>/<slug>/{page.html,expected.json,meta.json}.
 *
 *   tsx eval/gen/generate.ts            curated catalogue (flows.ts) + eval/recorded/*.json -> eval/fixtures/
 *   tsx eval/gen/generate.ts --matrix   generated matrix (matrix.ts) -> eval/fixtures-matrix/ (gitignored)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FLOWS, LIB } from "./flows.js";
import { matrixFlows } from "./matrix.js";
import { renderFlow } from "./render.js";
import type { FieldSpec, FlowSpec, StyleName } from "./spec.js";

const MATRIX = process.argv.includes("--matrix");
const root = join(process.cwd(), "eval", MATRIX ? "fixtures-matrix" : "fixtures");
// The matrix dir is generated output (gitignored): start clean so renamed flows leave no stale copies.
if (MATRIX) rmSync(root, { recursive: true, force: true });

/** Recorded structure specs (eval/record.ts) become curated flows; fields marked todo are rendered but not scored. */
function recordedFlows(): FlowSpec[] {
  const dir = join(process.cwd(), "eval", "recorded");
  if (!existsSync(dir)) return [];
  const STYLE_BY_BOARD: Record<string, StyleName> = {
    greenhouse: "greenhouse-react",
    lever: "lever",
    ashby: "ashby",
    workday: "workday",
    icims: "icims",
    smartrecruiters: "smartrecruiters",
    workable: "workable",
    jobvite: "jobvite",
    bamboohr: "bamboohr",
    rippling: "rippling",
    dover: "dover",
    oracle: "oracle",
    successfactors: "successfactors",
    taleo: "taleo",
    eightfold: "eightfold",
  };
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const spec = JSON.parse(readFileSync(join(dir, f), "utf8")) as {
        board: string;
        slug: string;
        host: string;
        steps: number;
        fields: (FieldSpec & { todo?: boolean })[];
      };
      const fields = spec.fields.map(
        (f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== "todo")) as FieldSpec,
      );
      const wizard =
        spec.steps > 1 ? Array.from({ length: spec.steps }, (_, i) => `Step ${String(i + 1)}`) : undefined;
      return LIB.flow(
        STYLE_BY_BOARD[spec.board] ?? "custom",
        spec.board,
        spec.host,
        `rec-${spec.slug}`,
        "Recorded Co",
        "Recorded role",
        fields,
        ["recorded"],
        {
          ...(wizard
            ? {
                wizard,
                steps: Array.from({ length: spec.steps * 2 - 1 }, (_, i) =>
                  i % 2 === 0
                    ? { action: "fill" as const }
                    : {
                        action: "click" as const,
                        selector: `[data-step='${String(i / 2 + 0.5)}'] [data-next]`,
                      },
                ),
              }
            : {}),
        },
      );
    });
}

const flows = MATRIX ? matrixFlows() : [...FLOWS, ...recordedFlows()];
let n = 0;
for (const flow of flows) {
  const dir = join(root, flow.board, flow.slug);
  mkdirSync(dir, { recursive: true });
  const { html, expected } = renderFlow(flow);
  writeFileSync(join(dir, "page.html"), html);
  writeFileSync(join(dir, "expected.json"), JSON.stringify(expected, null, 2) + "\n");
  writeFileSync(
    join(dir, "meta.json"),
    JSON.stringify(
      {
        board: flow.board,
        style: flow.style,
        host: flow.host,
        slug: flow.slug,
        title: `${flow.role} at ${flow.company}`,
        features: flow.features,
        steps: flow.steps ?? [{ action: "fill" }],
        generated: MATRIX ? "eval/gen/matrix.ts" : "eval/gen/flows.ts",
      },
      null,
      2,
    ) + "\n",
  );
  n++;
}
console.log(`wrote ${String(n)} flows to ${root}`);
