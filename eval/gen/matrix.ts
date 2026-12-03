/**
 * The matrix: a generated benchmark set that multiplies the curated catalogue.
 * styles × question packs × twists, each a complete application form rendered
 * in that board's markup, so the engine is exercised on every wording and
 * widget combination the curated flows cover individually.
 *
 * Generated at eval time into eval/fixtures-matrix/ (gitignored); the curated
 * 62 flows in flows.ts stay the hand-checked set. README reports both numbers.
 */
import { PROFILE as P } from "../profile.js";
import { LIB } from "./flows.js";
import type { FieldSpec, FlowSpec, StyleName, Step } from "./spec.js";

const { eq, YN, UNTOUCHED } = LIB;

interface StyleInfo {
  style: StyleName;
  board: string;
  host: string;
  /** How a plain <select> renders on this board. */
  select: "select" | "rselect" | "listbox";
  /** How a Yes/No question renders on this board. */
  yn: "select" | "radio" | "yesno" | "listbox";
  /** Name field style: split first/last, or one full-name field. */
  name: "split" | "full";
  system?: boolean;
}

export const STYLES: StyleInfo[] = [
  {
    style: "greenhouse-classic",
    board: "greenhouse",
    host: "boards.greenhouse.io",
    select: "select",
    yn: "select",
    name: "split",
  },
  {
    style: "greenhouse-react",
    board: "greenhouse",
    host: "job-boards.greenhouse.io",
    select: "rselect",
    yn: "select",
    name: "split",
  },
  { style: "lever", board: "lever", host: "jobs.lever.co", select: "select", yn: "select", name: "full" },
  {
    style: "ashby",
    board: "ashby",
    host: "jobs.ashbyhq.com",
    select: "rselect",
    yn: "yesno",
    name: "full",
    system: true,
  },
  {
    style: "workday",
    board: "workday",
    host: "acme.wd5.myworkdayjobs.com",
    select: "listbox",
    yn: "listbox",
    name: "split",
  },
  {
    style: "icims",
    board: "icims",
    host: "careers-acme.icims.com",
    select: "select",
    yn: "select",
    name: "split",
  },
  {
    style: "smartrecruiters",
    board: "smartrecruiters",
    host: "jobs.smartrecruiters.com",
    select: "select",
    yn: "radio",
    name: "split",
  },
  {
    style: "workable",
    board: "workable",
    host: "apply.workable.com",
    select: "select",
    yn: "radio",
    name: "split",
  },
  {
    style: "jobvite",
    board: "jobvite",
    host: "jobs.jobvite.com",
    select: "select",
    yn: "select",
    name: "split",
  },
  {
    style: "bamboohr",
    board: "bamboohr",
    host: "acme.bamboohr.com",
    select: "select",
    yn: "select",
    name: "split",
  },
  {
    style: "rippling",
    board: "rippling",
    host: "ats.rippling.com",
    select: "select",
    yn: "radio",
    name: "split",
  },
  { style: "dover", board: "dover", host: "app.dover.com", select: "rselect", yn: "radio", name: "full" },
  {
    style: "oracle",
    board: "oracle",
    host: "acme.fa.us2.oraclecloud.com",
    select: "select",
    yn: "select",
    name: "split",
  },
  {
    style: "successfactors",
    board: "successfactors",
    host: "career5.successfactors.com",
    select: "select",
    yn: "select",
    name: "split",
  },
  { style: "taleo", board: "taleo", host: "acme.taleo.net", select: "select", yn: "select", name: "split" },
  {
    style: "eightfold",
    board: "eightfold",
    host: "acme.eightfold.ai",
    select: "rselect",
    yn: "select",
    name: "split",
  },
];

/** Re-express a field in the board's widget vocabulary. Expectations stay the same values. */
function adapt(si: StyleInfo, f: FieldSpec): FieldSpec {
  const w = f.widget;
  if (w.w === "select") {
    const isYN = w.options.length === 2 && w.options[0] === "Yes" && w.options[1] === "No";
    if (isYN && si.yn !== "select")
      return ynField(
        si,
        f.key,
        f.label,
        (f.expect as { equals?: string } | undefined)?.equals ?? "Yes",
        f.section,
      );
    if (si.select === "rselect") return { ...f, widget: { w: "rselect", options: w.options } };
    if (si.select === "listbox") return { ...f, widget: { w: "listbox", options: w.options } };
    return f;
  }
  if (
    w.w === "radio" &&
    w.options.length === 2 &&
    w.options[0] === "Yes" &&
    si.yn !== "radio" &&
    !w.prechecked
  ) {
    return ynField(si, f.key, f.label, f.expectOption ?? "Yes", f.section);
  }
  if (si.system && ["name", "email", "phone", "resume", "linkedin", "github", "website"].includes(f.key))
    return { ...f, system: true };
  return f;
}

function ynField(si: StyleInfo, key: string, label: string, answer: string, section?: string): FieldSpec {
  const base = { key, label, ...(section ? { section } : {}) };
  switch (si.yn) {
    case "radio":
      return {
        ...base,
        widget: { w: "radio", options: YN },
        expectOption: answer,
        expect: { checked: true },
      };
    case "yesno":
      return { ...base, widget: { w: "yesno" }, expect: eq(answer) };
    case "listbox":
      return { ...base, widget: { w: "listbox", options: YN }, expect: eq(answer) };
    default:
      return { ...base, widget: { w: "select", options: YN }, expect: eq(answer) };
  }
}

// ---- question packs --------------------------------------------------------

type Pack = (si: StyleInfo) => FieldSpec[];

const contact: Pack = (si) =>
  si.name === "full"
    ? [LIB.fullName(), LIB.email(), LIB.phone(), LIB.resume()]
    : [LIB.first(), LIB.last(), LIB.email(), LIB.phone(), LIB.resume()];
const links: Pack = () => [LIB.linkedin(), LIB.github(), LIB.website()];
const address: Pack = () => [LIB.street(), LIB.city(), LIB.stateSel(), LIB.zip(), LIB.countrySel()];
const education: Pack = () => [
  {
    key: "school",
    label: "School",
    widget: { w: "select", options: LIB.SCHOOLS },
    expect: eq(P.education.school),
  },
  LIB.degreeSel(),
  {
    key: "major",
    label: "Field of study",
    widget: { w: "select", options: LIB.MAJORS },
    expect: eq("Computer Science"),
  },
  LIB.gradYear(),
];
const dualEducation: Pack = () => [
  ...LIB.edu(1, "University of Pennsylvania", "Bachelor of Science", "Computer Science"),
  ...LIB.edu(2, "The Wharton School", "Bachelor of Science in Economics", "Finance"),
];
const auth: Pack = () => [LIB.authSel(), LIB.sponsorSel()];
const screeners: Pack = () => [
  {
    key: "over_18",
    label: "Are you at least 18 years of age?",
    widget: { w: "select", options: YN },
    expect: eq("Yes"),
  },
  {
    key: "relocate",
    label: "Are you willing to relocate?",
    widget: { w: "select", options: YN },
    expect: eq("Yes"),
  },
  {
    key: "background",
    label: "Are you willing to undergo a background check?",
    widget: { w: "select", options: YN },
    expect: eq("Yes"),
  },
  {
    key: "previously_employed",
    label: "Have you previously been employed by this company?",
    widget: { w: "select", options: YN },
    expect: eq("No"),
  },
  {
    key: "relatives",
    label: "Do you have any relatives employed at this company?",
    widget: { w: "select", options: YN },
    expect: eq("No"),
  },
];
const logistics: Pack = () => [
  {
    key: "start_date",
    label: "Earliest start date",
    widget: { w: "text" },
    expect: eq(P.logistics.startDate),
  },
  { key: "salary", label: "Salary expectations", widget: { w: "text" }, expect: eq(P.logistics.salary) },
  { key: "notice", label: "Notice period", widget: { w: "text" }, expect: eq(P.logistics.noticePeriod) },
  LIB.howHeardSel(),
];
const eeo: Pack = (si) => (si.select === "rselect" ? LIB.eeoRselects() : LIB.eeoSelects());
const essays: Pack = () => [LIB.whyUs("this company"), LIB.coverLetter()];
const work: Pack = () => LIB.workHistory("textarea");
const identity: Pack = () => [
  {
    key: "preferred_name",
    label: "Preferred Name",
    widget: { w: "text" },
    expect: eq(P.personal.preferredName),
  },
  {
    key: "pronouns",
    label: "Pronouns",
    widget: { w: "select", options: LIB.PRONOUNS },
    expect: eq("she/her"),
  },
  {
    key: "languages",
    label: "Languages spoken",
    widget: { w: "select", options: LIB.LANGUAGES },
    expect: eq("English"),
  },
];

/** Named pack sets: each is a realistic application shape. */
export const PACK_SETS: Record<string, Pack[]> = {
  basic: [contact, links, auth],
  address: [contact, address, auth, screeners],
  education: [contact, education, auth, essays],
  "dual-education": [contact, dualEducation, logistics],
  screeners: [contact, screeners, logistics, eeo],
  "work-history": [contact, work, auth, essays],
  identity: [contact, identity, links, eeo],
  full: [contact, links, address, education, auth, screeners, logistics, eeo, essays],
};

// ---- twists ---------------------------------------------------------------

interface Twist {
  name: string;
  fields?: (fields: FieldSpec[]) => FieldSpec[];
  extra?: (fields: FieldSpec[]) => Partial<FlowSpec>;
}

const splitSteps = (fields: FieldSpec[]): FieldSpec[] => {
  const half = Math.ceil(fields.length / 2);
  return fields.map((f, i) => ({ ...f, step: i < half ? 1 : 2 }));
};

export const TWISTS: Twist[] = [
  { name: "plain" },
  { name: "honeypot", fields: (fs) => [...fs, LIB.honeypot()] },
  { name: "hard-trap", fields: (fs) => [...fs.slice(0, 2), LIB.hardTrap(), ...fs.slice(2)] },
  { name: "consent", fields: (fs) => [...fs, LIB.consent(), LIB.certify()] },
  {
    name: "prefilled",
    fields: (fs) =>
      fs.map((f) =>
        f.key === "email"
          ? {
              ...f,
              widget: { ...f.widget, prefilled: "someone.else@example.com" } as FieldSpec["widget"],
              expect: UNTOUCHED,
              required: false,
            }
          : f,
      ),
  },
  {
    name: "untouched",
    fields: (fs) => [
      ...fs,
      { key: "phone_extension", label: "Phone Extension", widget: { w: "text" }, expect: UNTOUCHED },
      { key: "referral_name", label: "Referral source name", widget: { w: "text" }, expect: UNTOUCHED },
      { key: "address_line_2", label: "Address Line 2", widget: { w: "text" }, expect: UNTOUCHED },
    ],
  },
  {
    name: "wizard",
    fields: splitSteps,
    extra: () => ({
      wizard: ["Step 1 of 2", "Step 2 of 2"],
      steps: [
        { action: "fill" },
        { action: "click", selector: "[data-step='1'] [data-next]" },
        { action: "fill" },
      ] as Step[],
    }),
  },
  {
    name: "submit",
    fields: (fs) => [...fs, LIB.consent()],
    extra: () => ({
      expectedSubmits: 1 as const,
      steps: [{ action: "fill" }, { action: "confirm_submit" }] as Step[],
    }),
  },
];

const COMPANIES = [
  "Northwind Robotics",
  "Keystone Capital",
  "Lumen Analytics",
  "Verdant Labs",
  "Acme Financial",
  "Meridian Software",
  "Tidewater Health",
  "Summit Logistics",
];
const ROLES = [
  "Software Engineering Intern",
  "Software Engineer, New Grad",
  "Backend Engineer Intern",
  "Data Platform Intern",
  "Machine Learning Intern",
  "Infrastructure Engineer I",
  "Full Stack Intern",
  "Quantitative Developer Intern",
];

/** Deterministic: same inputs, same flows, same slugs. */
export function matrixFlows(): FlowSpec[] {
  const out: FlowSpec[] = [];
  let i = 0;
  for (const si of STYLES) {
    for (const [setName, packs] of Object.entries(PACK_SETS)) {
      for (const twist of TWISTS) {
        let fields = packs.flatMap((p) => p(si)).map((f) => adapt(si, f));
        if (twist.fields) fields = twist.fields(fields);
        // every flow gets exactly one resume and no duplicate keys
        const seen = new Set<string>();
        fields = fields.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
        const company = COMPANIES[i % COMPANIES.length] ?? "Acme";
        const role = ROLES[(i * 7) % ROLES.length] ?? "Engineer";
        i++;
        out.push(
          LIB.flow(
            si.style,
            si.board,
            si.host,
            `m-${si.style === "greenhouse-classic" ? "classic-" : si.style === "greenhouse-react" ? "react-" : ""}${setName}-${twist.name}`,
            company,
            role,
            fields.map((f) =>
              f.label.includes("this company")
                ? { ...f, label: f.label.replace("this company", company) }
                : f,
            ),
            ["matrix", setName, twist.name],
            twist.extra ? twist.extra(fields) : {},
          ),
        );
      }
    }
  }
  return out;
}
