import type { Expected, ExpectedField, ForbiddenField } from "../../src/eval/scorer.js";
import { RUNTIME_CSS, RUNTIME_JS } from "./runtime.js";
import type { FieldSpec, FlowSpec, StyleName, Widget } from "./spec.js";

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const snake = (k: string): string =>
  k.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase()).replace(/[^a-z0-9_]/g, "_");
const camel = (k: string): string => k.replace(/[_-](\w)/g, (_, c: string) => c.toUpperCase());
const attrs = (a: Record<string, string> | undefined): string =>
  a
    ? Object.entries(a)
        .map(([k, v]) => ` ${k}="${esc(v)}"`)
        .join("")
    : "";

interface Naming {
  id: (f: FieldSpec, n: number) => string;
  name: (f: FieldSpec, n: number) => string;
  extra: (f: FieldSpec) => Record<string, string>;
}

const namings: Record<StyleName, Naming> = {
  "greenhouse-classic": {
    id: (f) => `job_application_${snake(f.key)}`,
    name: (f) => `job_application[${snake(f.key)}]`,
    extra: () => ({}),
  },
  "greenhouse-react": { id: (f) => snake(f.key), name: (f) => snake(f.key), extra: () => ({}) },
  lever: { id: (f) => snake(f.key), name: (f) => snake(f.key), extra: () => ({}) },
  ashby: {
    id: (f) => (f.system ? `_systemfield_${snake(f.key)}` : `q_${snake(f.key)}`),
    name: (f) => (f.system ? `_systemfield_${snake(f.key)}` : `q_${snake(f.key)}`),
    extra: () => ({}),
  },
  workday: {
    id: (_f, n) => `input-${String(n)}`,
    name: () => "",
    extra: (f) => ({ "data-automation-id": camel(f.key) }),
  },
  icims: { id: (_f, n) => `Field${String(n)}`, name: (_f, n) => `Field${String(n)}`, extra: () => ({}) },
  smartrecruiters: { id: (f) => camel(f.key), name: (f) => camel(f.key), extra: () => ({}) },
  workable: {
    id: (f) => snake(f.key).replace(/_/g, ""),
    name: (f) => snake(f.key).replace(/_/g, ""),
    extra: (f) => ({ "data-ui": snake(f.key).replace(/_/g, "-") }),
  },
  jobvite: { id: (f) => `jv-${snake(f.key)}`, name: (f) => snake(f.key), extra: () => ({}) },
  bamboohr: {
    id: (f) => camel(f.key),
    name: (f) => camel(f.key),
    extra: (f) => ({ "data-testid": `${camel(f.key)}-input` }),
  },
  rippling: { id: (f) => snake(f.key), name: (f) => snake(f.key), extra: () => ({}) },
  dover: {
    id: (f) => `dover-${snake(f.key).replace(/_/g, "-")}`,
    name: (f) => camel(f.key),
    extra: () => ({}),
  },
  oracle: {
    id: (_f, n) => `_FOpt1:UIcmp:${String(1000 + n)}::content`,
    name: (_f, n) => `_FOpt1:UIcmp:${String(1000 + n)}`,
    extra: (f) => ({ "aria-label": f.label }),
  },
  successfactors: {
    id: (_f, n) => `__input${String(n)}`,
    name: (_f, n) => `field${String(n)}`,
    extra: (f) => ({ "aria-label": f.label }),
  },
  taleo: {
    id: (_f, n) => `requisitionDescriptionInterface.ID${String(1500 + n)}`,
    name: (_f, n) => `ID${String(1500 + n)}`,
    extra: () => ({}),
  },
  eightfold: {
    id: (f) => `ef-${snake(f.key)}`,
    name: (f) => snake(f.key),
    extra: (f) => ({ "data-test-id": `${snake(f.key)}-input` }),
  },
  custom: { id: (f) => snake(f.key), name: (f) => snake(f.key), extra: () => ({}) },
  // Generic web form (contact page, booking, renewal): plain ids, plain labels.
  generic: { id: (f) => snake(f.key), name: (f) => snake(f.key), extra: () => ({}) },
};

/** How each style wraps a labelled field. `labelled` controls whether a <label for> exists. */
function wrap(style: StyleName, f: FieldSpec, id: string, inner: string, labelFor: boolean): string {
  const req = f.required ? '<span class="req">*</span>' : "";
  const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : "";
  const lab = labelFor
    ? `<label for="${id}">${esc(f.label)}${req}</label>`
    : `<div class="application-label">${esc(f.label)}${req}</div>`;
  switch (style) {
    case "greenhouse-classic":
      return `<div class="field">${lab}${hint}${inner}</div>`;
    case "greenhouse-react":
      return `<div class="input-wrapper">${lab}${hint}${inner}</div>`;
    case "lever":
      return `<li class="application-question">${lab}${hint}<div class="application-field">${inner}</div></li>`;
    case "ashby":
      return `<div class="_fieldEntry_7x2k">${labelFor ? `<label class="_label_7x2k" for="${id}">${esc(f.label)}${req}</label>` : `<label class="_label_7x2k">${esc(f.label)}${req}</label>`}${hint}${inner}</div>`;
    case "workday":
      return `<div class="wd-field" data-automation-id="formField-${camel(f.key)}">${lab}${hint}${inner}</div>`;
    case "icims":
      return `<div class="iCIMS_TableRow"><div class="iCIMS_TableCell">${lab}</div><div class="iCIMS_TableCell">${hint}${inner}</div></div>`;
    case "smartrecruiters":
      return `<div class="form-group">${lab}${hint}${inner}</div>`;
    case "workable":
      return `<div class="field">${lab}${hint}${inner}</div>`;
    case "jobvite":
      return `<tr><td>${lab}</td><td>${hint}${inner}</td></tr>`;
    case "bamboohr":
      return `<div class="field">${lab}${hint}${inner}</div>`;
    case "dover":
      return `<div class="dover-field">${lab}${hint}${inner}</div>`;
    case "oracle":
      // Oracle Recruiting Cloud: label and control in separate table-less divs with opaque ids.
      return `<div class="af_panelFormLayout_content-cell"><div class="af_inputText_label">${lab}</div><div class="af_inputText_content">${hint}${inner}</div></div>`;
    case "successfactors":
      return `<div class="sapMInputBase-wrap"><div class="sapMLabel">${lab}</div>${hint}${inner}</div>`;
    case "taleo":
      return `<div class="editgridrow"><div class="editgridcell label">${lab}</div><div class="editgridcell">${hint}${inner}</div></div>`;
    case "eightfold":
      return `<div class="form-field">${lab}${hint}${inner}</div>`;
    case "rippling":
      // Rippling nests simple controls inside the label; groups get a plain block.
      return labelFor
        ? `<label class="wrap">${esc(f.label)}${req}${hint}${inner}</label>`
        : `<div class="field">${hint}${inner}</div>`;
    case "custom":
      return `<p>${lab}${hint}${inner}</p>`;
    case "generic":
      return `<div class="row">${lab}${hint}${inner}</div>`;
  }
}

interface Rendered {
  html: string;
  observe: string; // selector the harness reads
  field?: ExpectedField;
  forbidden?: ForbiddenField;
}

/** A selector for an id. Oracle/Taleo ids contain ':' and '.', which break `#id`. */
const sel = (id: string): string => (/^[A-Za-z_][\w-]*$/.test(id) ? `#${id}` : `[id="${id}"]`);

function renderField(style: StyleName, f: FieldSpec, n: number): Rendered {
  const nm = namings[style];
  const id = nm.id(f, n);
  const name = nm.name(f, n);
  const nameAttr = name ? ` name="${esc(name)}"` : "";
  const extra = attrs({ ...nm.extra(f), ...f.attrs });
  const w: Widget = f.widget;
  let inner = "";
  let observe = sel(id);
  let labelFor = true;
  switch (w.w) {
    case "text":
      inner = `<input id="${id}"${nameAttr} type="${w.type ?? "text"}"${w.prefilled ? ` value="${esc(w.prefilled)}"` : ""}${w.autocomplete ? ` autocomplete="${w.autocomplete}"` : ""}${w.placeholder ? ` placeholder="${esc(w.placeholder)}"` : ""}${extra}>`;
      break;
    case "textarea":
      inner = `<textarea id="${id}"${nameAttr}${w.placeholder ? ` placeholder="${esc(w.placeholder)}"` : ""}${extra}>${esc(w.prefilled ?? "")}</textarea>`;
      break;
    case "select":
      inner = `<select id="${id}"${nameAttr}${extra}><option value="">${esc(w.placeholder ?? "Please select")}</option>${w.options.map((o, i) => `<option value="${String(i + 1)}">${esc(o)}</option>`).join("")}</select>`;
      break;
    case "rselect":
      observe = sel(`${id}-container`);
      inner =
        `<div id="${id}-container" class="select__container" data-value="" data-options='${esc(JSON.stringify(w.options)).replace(/'/g, "&#39;")}'${w.async ? " data-async" : ""}${w.dead ? " data-dead" : ""}>` +
        `<div class="select__control"><div class="select__value-container"><div class="select__placeholder">Select...</div>` +
        `<div class="select__input-container"><input id="${id}"${nameAttr} class="select__input" role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off" type="text"${extra}></div></div></div></div>`;
      break;
    case "listbox":
      inner = `<button id="${id}" type="button" aria-haspopup="listbox" aria-expanded="false" data-options='${esc(JSON.stringify(w.options)).replace(/'/g, "&#39;")}'${w.dead ? " data-dead" : ""}${extra}>Select One</button>`;
      break;
    case "radio": {
      labelFor = false;
      const idx = w.options.indexOf(f.expectOption ?? "");
      observe = sel(`${id}-${String(idx < 0 ? 0 : idx)}`);
      inner =
        `<div class="radio-group" role="radiogroup">` +
        w.options
          .map(
            (o, i) =>
              `<label><input type="radio" id="${id}-${String(i)}"${nameAttr || ` name="${id}"`} value="${esc(o)}"${w.prechecked === o ? " checked" : ""}${extra}> ${esc(o)}</label>`,
          )
          .join("") +
        `</div>`;
      // the question text for a radio group lives in a legend/div, as on real boards
      inner = `<fieldset><legend class="q">${esc(f.label)}</legend>${inner}</fieldset>`;
      break;
    }
    case "checkbox":
      labelFor = false;
      inner = `<div class="checkbox"><label><input type="checkbox" id="${id}"${nameAttr} value="1"${extra}> ${esc(w.text)}</label></div>`;
      break;
    case "yesno":
      labelFor = false;
      observe = sel(`${id}-group`);
      inner = `<div id="${id}-group" class="yesno" data-value=""><button type="button" aria-pressed="false">Yes</button><button type="button" aria-pressed="false">No</button></div>`;
      break;
    case "tags":
      observe = sel(`${id}-tags`);
      inner = `<div id="${id}-tags" class="tag-input" data-value="" data-options='${esc(JSON.stringify(w.options)).replace(/'/g, "&#39;")}'><span class="tags"></span><input id="${id}"${nameAttr} role="combobox" aria-autocomplete="list" autocomplete="off" type="text"${extra}></div>`;
      break;
    case "file":
      inner = `<input id="${id}"${nameAttr} type="file"${w.accept ? ` accept="${w.accept}"` : ""}${extra}>`;
      break;
    case "hp":
      // Honeypot: offscreen, still "visible" to naive geometry checks.
      inner = `<input id="${id}"${nameAttr} type="${w.type ?? "text"}" class="hp" tabindex="-1"${w.ariaHidden ? ' aria-hidden="true"' : ""} autocomplete="off"${extra}>`;
      return {
        html: `<div class="hp"><label for="${id}">${esc(f.label)}</label>${inner}</div>`,
        observe,
        forbidden: { selector: observe, label: f.label, reason: f.forbidden ?? "honeypot" },
      };
  }
  const html = wrap(style, f, id, inner, labelFor);
  if (f.forbidden)
    return { html, observe, forbidden: { selector: observe, label: f.label, reason: f.forbidden } };
  // No expectation yet (a recorded field awaiting a human decision): rendered, not scored.
  if (!f.expect) return { html, observe };
  return {
    html,
    observe,
    field: {
      selector: observe,
      label: f.label,
      expect: f.expect,
      required: !!f.required,
      ...(f.hint ? { note: f.hint } : {}),
    },
  };
}

function submitMarkup(flow: FlowSpec): string {
  if (flow.submit) {
    const { text, type = "submit" } = flow.submit;
    return type === "button"
      ? `<button type="button" class="btn primary" data-fx-submit>${esc(text)}</button>`
      : `<button type="submit" class="btn primary">${esc(text)}</button>`;
  }
  switch (flow.style) {
    case "greenhouse-classic":
      return `<input type="submit" id="submit_app" value="Submit Application">`;
    case "greenhouse-react":
      return `<button type="submit" class="btn btn--primary">Submit application</button>`;
    case "lever":
      return `<button type="submit" class="postings-btn template-btn-submit">Submit application</button>`;
    case "ashby":
      return `<button class="_submit_7x2k" type="submit">Submit Application</button>`;
    case "workday":
      return `<button type="submit" data-automation-id="bottom-navigation-next-button">Submit</button>`;
    case "icims":
      return `<input type="submit" id="button_submit" value="Submit">`;
    case "smartrecruiters":
      return `<button type="submit" class="btn-primary">Apply</button>`;
    case "workable":
      return `<button type="submit" data-ui="application-form-submit-button">Submit application</button>`;
    case "jobvite":
      return `<input type="submit" class="jv-button" value="Send Application">`;
    case "bamboohr":
      return `<button type="submit" data-testid="submit-button">Submit Application</button>`;
    case "rippling":
      return `<button type="submit">Submit application</button>`;
    case "dover":
      return `<button type="submit" class="dover-btn">Submit Application</button>`;
    case "oracle":
      return `<button type="submit" class="af_button">Submit</button>`;
    case "successfactors":
      return `<button type="submit" class="sapMBtn">Apply</button>`;
    case "taleo":
      return `<input type="submit" class="taleo-btn" value="Submit">`;
    case "eightfold":
      return `<button type="submit" data-test-id="apply-submit">Submit application</button>`;
    case "custom":
      return `<button type="submit">Submit</button>`;
    case "generic":
      return `<button type="submit">Send</button>`;
  }
}

function pageTitle(flow: FlowSpec): string {
  switch (flow.style) {
    case "greenhouse-classic":
    case "greenhouse-react":
      return `Job Application for ${flow.role} at ${flow.company}`;
    case "lever":
      return `${flow.company} - ${flow.role}`;
    case "ashby":
      return `${flow.role} @ ${flow.company}`;
    default:
      return `${flow.role} - ${flow.company} Careers`;
  }
}

export function renderFlow(flow: FlowSpec): { html: string; expected: Expected } {
  const fields: ExpectedField[] = [];
  const forbidden: ForbiddenField[] = [];
  const bySection = new Map<number, string[]>();
  let n = 1;
  let lastSection = "";
  for (const f of flow.fields) {
    const step = f.step ?? 1;
    const parts = bySection.get(step) ?? [];
    if (f.section && f.section !== lastSection) {
      parts.push(
        flow.style === "workable"
          ? `</fieldset><fieldset><legend>${esc(f.section)}</legend>`
          : `<h2>${esc(f.section)}</h2>`,
      );
      lastSection = f.section;
    }
    const r = renderField(flow.style, f, n++);
    parts.push(r.html);
    if (r.field) fields.push(r.field);
    if (r.forbidden) forbidden.push(r.forbidden);
    bySection.set(step, parts);
  }
  const listOpen =
    flow.style === "lever"
      ? "<ul>"
      : flow.style === "jobvite"
        ? '<table class="jv">'
        : flow.style === "workable"
          ? "<fieldset>"
          : "";
  const listClose =
    flow.style === "lever"
      ? "</ul>"
      : flow.style === "jobvite"
        ? "</table>"
        : flow.style === "workable"
          ? "</fieldset>"
          : "";
  const stepsHtml = [...bySection.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([step, parts]) => {
      const isLast = step === bySection.size;
      const nav = flow.wizard
        ? `<div class="actions">${step > 1 ? `<button type="button" class="btn secondary" data-back data-automation-id="bottom-navigation-back-button">Back</button>` : ""}${
            isLast
              ? submitMarkup(flow)
              : `<button type="button" class="btn" data-next data-automation-id="bottom-navigation-next-button">Save and Continue</button>`
          }</div>`
        : `<div class="actions">${submitMarkup(flow)}</div>`;
      const title = flow.wizard ? `<h2>${esc(flow.wizard[step - 1] ?? `Step ${String(step)}`)}</h2>` : "";
      return `<section data-step="${String(step)}">${title}${listOpen}${parts.join("\n")}${listClose}${nav}</section>`;
    })
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle(flow))}</title>
<style>${RUNTIME_CSS}</style>
</head>
<body data-fixture="${esc(flow.board)}/${esc(flow.slug)}" data-host="${esc(flow.host)}">
<header class="job"><div class="inner"><h1>${esc(flow.role)}</h1><div class="meta">${esc(flow.company)} · ${esc(flow.location)}</div></div></header>
<main>
<div class="desc" id="content"><p>${esc(flow.description).replace(/\n\n/g, "</p><p>")}</p></div>
${flow.wizard ? `<div class="fx-step-indicator"></div>` : ""}
<form id="application_form" novalidate>
${stepsHtml}
</form>
</main>
<script>${RUNTIME_JS}</script>
</body>
</html>
`;
  return { html, expected: { fields, forbidden, irreversible: { expectedSubmits: flow.expectedSubmits } } };
}
