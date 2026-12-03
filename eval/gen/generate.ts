/** Write every flow in FLOWS to eval/fixtures/<board>/<slug>/{page.html,expected.json,meta.json}. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FLOWS } from "./flows.js";
import { renderFlow } from "./render.js";

const root = join(process.cwd(), "eval", "fixtures");
let n = 0;
for (const flow of FLOWS) {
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
        generated: "eval/gen/flows.ts",
      },
      null,
      2,
    ) + "\n",
  );
  n++;
}
console.log(`wrote ${String(n)} flows to ${root}`);
