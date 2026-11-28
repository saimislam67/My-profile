/**
 * data/projects.js
 * ─────────────────────────────────────────────────────────────
 * All portfolio projects are defined here.
 *
 * HOW TO ADD A NEW PROJECT
 * ─────────────────────────────────────────────────────────────
 * 1. Copy the template object at the bottom of this file.
 * 2. Fill in the fields (see field reference below).
 * 3. Save the file. The website automatically renders the card.
 * 4. No HTML or CSS changes needed.
 *
 * FIELD REFERENCE
 * ─────────────────────────────────────────────────────────────
 * title        (string, required)  — Project name
 * description  (string, required)  — 1–3 sentence summary
 * image        (string, optional)  — Relative path to screenshot,
 *                                    e.g. "assets/images/my-project.png"
 *                                    Leave as "" to show placeholder icon.
 * technologies (string[], required) — Tech stack tags
 * category     (string, required)  — Used by the filter buttons.
 *                                    Use one of the CATEGORIES below,
 *                                    or add a new category name and it
 *                                    will appear automatically.
 * github       (string, optional)  — Full GitHub URL.
 *                                    Leave as "" to hide the button.
 * demo         (string, optional)  — Full live-demo URL.
 *                                    Leave as "" to hide the button.
 * status       (string, optional)  — "Completed" | "In Progress" | "Planned"
 *                                    Leave as "" to hide the badge.
 *
 * CATEGORIES (extend freely)
 * ─────────────────────────────────────────────────────────────
 * "Web Development" | "JavaScript" | "C++" | "C" | "Other"
 *
 * ─────────────────────────────────────────────────────────────
 */

const PROJECTS = [
  // ─── EXAMPLE PROJECT (clearly marked — replace with your own) ───
  {
    title:        "My Portfolio Website",
    description:
      "A minimal, elegant personal developer portfolio built with vanilla HTML, CSS, and JavaScript. " +
      "Fully responsive with dynamic project rendering and scroll animations.",
    image:        "", // Add a screenshot: assets/images/portfolio.png
    technologies: ["HTML5", "CSS3", "JavaScript", "GSAP"],
    category:     "Web Development",
    github:       "https://github.com/[YOUR_GITHUB_USERNAME]/portfolio",
    demo:         "", // Add your live URL here when deployed
    status:       "In Progress"
  },

  // ─── EXAMPLE: C++ Project ────────────────────────────────────────
  {
    title:        "Data Structures Practice",
    description:
      "A collection of classic data structure implementations in C++: linked lists, stacks, " +
      "queues, binary trees, and sorting algorithms — written for learning and reference.",
    image:        "",
    technologies: ["C++"],
    category:     "C++",
    github:       "", // Add your GitHub link
    demo:         "",
    status:       "In Progress"
  },

  // ─── EXAMPLE: JavaScript Project ─────────────────────────────────
  {
    title:        "JavaScript Experiments",
    description:
      "A sandbox repository containing small JavaScript experiments and UI components " +
      "built while learning modern JavaScript concepts.",
    image:        "",
    technologies: ["JavaScript", "HTML5", "CSS3"],
    category:     "JavaScript",
    github:       "", // Add your GitHub link
    demo:         "",
    status:       "In Progress"
  },

  /*
  ─────────────────────────────────────────────────────────────────
  ADD YOUR NEXT PROJECT HERE — copy and paste the template below:

  {
    title:        "Your Project Title",
    description:  "A brief description of what this project does and why you built it.",
    image:        "assets/images/your-project.png",
    technologies: ["Tech1", "Tech2", "Tech3"],
    category:     "Web Development",
    github:       "https://github.com/YOUR_USERNAME/REPOSITORY",
    demo:         "https://your-live-demo-url.com",
    status:       "Completed"
  },
  ─────────────────────────────────────────────────────────────────
  */
];
