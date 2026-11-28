/**
 * data/achievements.js
 * ─────────────────────────────────────────────────────────────
 * Achievements, education, research interests, and contact
 * information are all defined here.
 *
 * HOW TO ADD AN ACHIEVEMENT
 * ─────────────────────────────────────────────────────────────
 * Append an object to the ACHIEVEMENTS array:
 * {
 *   title:       "Achievement Title",
 *   description: "Short description.",
 *   icon:        "lucide-icon-name",
 *   date:        "Month YYYY"
 * }
 *
 * HOW TO ADD A RESEARCH INTEREST
 * ─────────────────────────────────────────────────────────────
 * Append an object to the RESEARCH array.
 *
 * HOW TO UPDATE CONTACT INFO
 * ─────────────────────────────────────────────────────────────
 * Edit the CONTACT array — replace placeholder values.
 * ─────────────────────────────────────────────────────────────
 */


/* ---- EDUCATION ------------------------------------------------- */
const EDUCATION = [
  {
    institution: "Chittagong University of Engineering and Technology (CUET)",
    degree:      "B.Sc. in Computer Science and Engineering (CSE)",
    date:        "2024 — Present",
    detail:      "First Year · Chittagong, Bangladesh",
    current:     true
  },
  {
    institution: "[YOUR_SCHOOL / COLLEGE NAME]",
    degree:      "Higher Secondary Certificate (HSC)",
    date:        "[YEAR]",
    detail:      "[Add GPA or result here]",
    current:     false
  }
  /*
  ADD MORE EDUCATION:
  {
    institution: "Your Institution",
    degree:      "Your Degree",
    date:        "YYYY — YYYY",
    detail:      "Details, GPA, location",
    current:     false
  },
  */
];


/* ---- RESEARCH INTERESTS ---------------------------------------- */
const RESEARCH = [
  {
    title:       "Software Engineering",
    description: "Interested in software design principles, architecture patterns, and how large-scale software systems are built and maintained.",
    icon:        "layers"
  },
  {
    title:       "Algorithms & Data Structures",
    description: "Exploring efficient algorithm design, complexity analysis, and their applications in real-world problems.",
    icon:        "cpu"
  },
  {
    title:       "Web Technologies",
    description: "Following the evolution of the open web platform — APIs, performance, accessibility, and browser standards.",
    icon:        "globe"
  },
  {
    title:       "Systems Programming",
    description: "Curious about how operating systems, compilers, and low-level systems work under the hood.",
    icon:        "terminal"
  }
  /*
  ADD MORE RESEARCH INTERESTS:
  {
    title:       "Machine Learning",
    description: "Brief description of your interest.",
    icon:        "brain"
  },
  */
];


/* ---- ACHIEVEMENTS ---------------------------------------------- */
const ACHIEVEMENTS = [
  /*
  ─────────────────────────────────────────────────────────────────
  Achievements will be added here as they are earned.

  TEMPLATE:
  {
    title:       "Achievement Title",
    description: "What you achieved, contest name, platform, etc.",
    icon:        "trophy",   // or "award", "medal", "star", "certificate"
    date:        "Month YYYY"
  },
  ─────────────────────────────────────────────────────────────────
  */
];


/* ---- CONTACT ---------------------------------------------------- */
const CONTACT = [
  {
    label:    "Email",
    value:    "[YOUR_EMAIL@example.com]",
    icon:     "mail",
    href:     "mailto:[YOUR_EMAIL@example.com]",
    external: false
  },
  {
    label:    "GitHub",
    value:    "github.com/[YOUR_GITHUB_USERNAME]",
    icon:     "github",
    href:     "https://github.com/[YOUR_GITHUB_USERNAME]",
    external: true
  },
  {
    label:    "LinkedIn",
    value:    "linkedin.com/in/[YOUR_LINKEDIN_USERNAME]",
    icon:     "linkedin",
    href:     "https://linkedin.com/in/[YOUR_LINKEDIN_USERNAME]",
    external: true
  },
  {
    label:    "Facebook",
    value:    "facebook.com/[YOUR_FACEBOOK_USERNAME]",
    icon:     "facebook",
    href:     "https://facebook.com/[YOUR_FACEBOOK_USERNAME]",
    external: true
  }
  /*
  ─────────────────────────────────────────────────────────────────
  ADD MORE CONTACT LINKS — copy and paste a block:

  {
    label:    "Twitter / X",
    value:    "@yourusername",
    icon:     "twitter",
    href:     "https://twitter.com/yourusername",
    external: true
  },
  {
    label:    "Website",
    value:    "yourwebsite.com",
    icon:     "globe",
    href:     "https://yourwebsite.com",
    external: true
  },
  ─────────────────────────────────────────────────────────────────
  */
];
