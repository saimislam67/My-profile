/**
 * data/skills.js
 * ─────────────────────────────────────────────────────────────
 * All skill categories and individual skills are defined here.
 *
 * HOW TO ADD A NEW SKILL
 * ─────────────────────────────────────────────────────────────
 * 1. Find the right category object below (or add a new one).
 * 2. Add the skill name string to the "skills" array.
 * 3. Save. The website re-renders automatically.
 *
 * HOW TO ADD A NEW CATEGORY
 * ─────────────────────────────────────────────────────────────
 * Append a new object to the SKILLS array:
 * {
 *   category: "Category Name",
 *   icon:     "lucide-icon-name",   // see: lucide.dev/icons
 *   skills:   ["Skill A", "Skill B"]
 * }
 *
 * NOTE: No skill level or proficiency percentage is shown,
 *       only the skill name — honest and clean.
 * ─────────────────────────────────────────────────────────────
 */

const SKILLS = [
  {
    category: "Programming Languages",
    icon:     "code-2",
    skills:   [
      "C",
      "C++",
      "JavaScript"
      // Add more languages as you learn them
    ]
  },
  {
    category: "Frontend Development",
    icon:     "monitor",
    skills:   [
      "HTML5",
      "CSS3",
      "Responsive Design",
      "DOM Manipulation"
      // Add: "React", "TypeScript", "Tailwind CSS", etc.
    ]
  },
  {
    category: "Tools & Technologies",
    icon:     "wrench",
    skills:   [
      "Git",
      "GitHub",
      "VS Code",
      "Command Line"
      // Add: "Linux", "Docker", "npm", "Webpack", etc.
    ]
  },
  {
    category: "Technical Interests",
    icon:     "telescope",
    skills:   [
      "Data Structures",
      "Algorithms",
      "Software Architecture",
      "Web Development",
      "Software Engineering",
      "Research"
      // Add more as your interests grow
    ]
  }
];
