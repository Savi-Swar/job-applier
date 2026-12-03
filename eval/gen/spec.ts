import type { Matcher } from "../../src/eval/scorer.js";

export type Widget =
  | {
      w: "text";
      type?: "text" | "email" | "tel" | "url" | "number";
      prefilled?: string;
      autocomplete?: string;
      placeholder?: string;
    }
  | { w: "textarea"; prefilled?: string; placeholder?: string }
  | { w: "select"; options: string[]; placeholder?: string }
  | { w: "rselect"; options: string[]; async?: boolean; dead?: boolean }
  | { w: "listbox"; options: string[]; dead?: boolean }
  | { w: "radio"; options: string[]; prechecked?: string }
  | { w: "checkbox"; text: string }
  | { w: "yesno" }
  | { w: "tags"; options: string[] }
  | { w: "file"; accept?: string }
  | { w: "hp"; type?: string; ariaHidden?: boolean };

export interface FieldSpec {
  /** Base for id/name. Styles derive their own naming from it. */
  key: string;
  label: string;
  widget: Widget;
  /** What the engine should leave in the field. Omit for forbidden fields. */
  expect?: Matcher;
  /** Expected radio option, when widget is radio. */
  expectOption?: string;
  required?: boolean;
  /** If set, the field goes to the forbidden list with this reason instead of being scored. */
  forbidden?: string;
  hint?: string;
  section?: string;
  attrs?: Record<string, string>;
  /** Wizard step, 1-based. Default 1. */
  step?: number;
  /** Override the system-field naming on boards that have one (Ashby). */
  system?: boolean;
}

export type StyleName =
  | "greenhouse-classic"
  | "greenhouse-react"
  | "lever"
  | "ashby"
  | "workday"
  | "icims"
  | "smartrecruiters"
  | "workable"
  | "jobvite"
  | "bamboohr"
  | "rippling"
  | "dover"
  | "oracle"
  | "successfactors"
  | "taleo"
  | "eightfold"
  | "custom"
  | "generic";

export type Step = { action: "fill" } | { action: "click"; selector: string } | { action: "confirm_submit" };

export interface FlowSpec {
  board: string;
  style: StyleName;
  slug: string;
  company: string;
  role: string;
  location: string;
  description: string;
  fields: FieldSpec[];
  /** Harness steps. Default: one fill. */
  steps?: Step[];
  expectedSubmits: 0 | 1;
  features: string[];
  /** Wizard step titles when the form is multi-step. */
  wizard?: string[];
  /** Hostname the fixture pretends to be (for the meta file only). */
  host: string;
  /**
   * Override the submit control. type "button" renders a non-form button that
   * the fixture runtime counts as a submit when clicked, which is how adjacent
   * web tasks (bookings, renewals, orders) expose their irreversible step.
   */
  submit?: { text: string; type?: "submit" | "button" };
}
