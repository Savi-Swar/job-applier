/**
 * The eval persona. Fictional. Shaped exactly like the profile options.js saves
 * to chrome.storage.local, so content.js reads it unchanged.
 */
export const PROFILE = {
  personal: {
    firstName: "Ada",
    lastName: "Nakamura",
    preferredName: "Ada",
    email: "ada.nakamura@example.com",
    phone: "+1 215-555-0142",
    pronouns: "she/her",
    address: {
      street: "3401 Walnut St Apt 4B",
      city: "Philadelphia",
      state: "Pennsylvania",
      zip: "19104",
      country: "United States",
    },
  },
  links: {
    linkedin: "https://www.linkedin.com/in/ada-nakamura",
    github: "https://github.com/adanakamura",
    website: "https://ada.example.dev",
  },
  education: {
    school: "University of Pennsylvania",
    degree: "Bachelor of Science",
    major: "Computer Science",
    gradYear: "2028",
    startYear: "2024",
    gpa: "3.8",
  },
  education2: {
    school: "The Wharton School",
    degree: "Bachelor of Science in Economics",
    major: "Finance",
    gradYear: "2028",
    startYear: "2024",
    gpa: "3.7",
  },
  work: { company: "Bridge AI", title: "Co-founder, Software Engineer", yearsExperience: "2" },
  experience: [
    {
      company: "Bridge AI",
      title: "Co-founder, Software Engineer",
      location: "Philadelphia, PA",
      description:
        "Built multi-provider LLM routing and a pgvector retrieval pipeline serving 40 pilot customers.",
    },
    {
      company: "Penn Engineering",
      title: "Teaching Assistant, CIS 1210",
      location: "Philadelphia, PA",
      description:
        "Ran weekly recitations for 60 students and wrote autograder tests for data structures assignments.",
    },
  ],
  authorization: { authorizedUS: "Yes", needsSponsorship: "Yes", visaStatus: "F-1 student visa" },
  logistics: {
    salary: "Open to market rate",
    noticePeriod: "2 weeks",
    startDate: "June 2027",
    howHeard: "LinkedIn",
    relocate: "Yes",
    over18: "Yes",
    backgroundCheck: "Yes",
    previouslyEmployed: "No",
    relativesAtCompany: "No",
    clearance: "No",
    nonCompete: "No",
  },
  demographics: {},
  skills: ["Python", "TypeScript", "Rust", "PostgreSQL", "PyTorch"],
  languages: ["English", "Japanese"],
  answers: [{ match: ["security clearance"], value: "No" }],
  highlightsText:
    "Co-founded Bridge AI: LLM agents with multi-provider routing and pgvector RAG. Built an LLM inference server from scratch (nanoserve). Prediction-market microstructure research.",
  skillsText: "Python, TypeScript, Rust, PostgreSQL, PyTorch",
  tone: "direct",
} as const;

export const PHONE_NATIONAL = "215-555-0142";
export const FULL_NAME = `${PROFILE.personal.firstName} ${PROFILE.personal.lastName}`;

/** Decline wordings the engine will accept for an EEO field, in the order it tries them. */
export const DECLINE_OPTIONS = [
  "Decline to self-identify",
  "I don't wish to answer",
  "I do not wish to answer",
  "Prefer not to say",
  "I prefer not to answer",
  "Choose not to disclose",
];

/** A one-page PDF as a data URL so the engine's resume attach path runs for real. */
export const RESUME = {
  id: "r1",
  name: "Ada_Nakamura_Resume.pdf",
  type: "application/pdf",
  usedFor: "software engineering",
  dataUrl:
    "data:application/pdf;base64," +
    Buffer.from(
      "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
    ).toString("base64"),
};

export const STORAGE_SEED = {
  profile: PROFILE,
  resumes: [RESUME],
  activeResumeId: RESUME.id,
  templates: [],
  answerMemory: [],
  settings: { autoFill: true },
  tracker: {},
  gapLog: {},
};
