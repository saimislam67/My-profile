# Personal Developer Portfolio

A minimal, elegant, and expandable personal developer portfolio website built with **vanilla HTML5, CSS3, and JavaScript** — no frameworks required.

Designed to grow with your programming journey. Add new projects, skills, and achievements by editing simple data files — no HTML restructuring needed.

---

## ✨ Features

- 🌙 **Dark / Light theme** — persists via `localStorage`, respects system preference
- 📂 **Dynamic project cards** — rendered from a data file; add projects by editing one object
- 🔗 **GitHub & Live Demo buttons** — conditionally shown; links open safely in new tabs
- 🔍 **Category filters** — filter projects by tag without page reload
- 🎞️ **Scroll animations** — lightweight IntersectionObserver + optional GSAP
- ⌨️ **Typed hero subtitle** — cycles through role descriptions
- 📱 **Fully responsive** — mobile, tablet, laptop, desktop
- ♿ **Accessible** — ARIA labels, keyboard navigation, `prefers-reduced-motion` support
- 🧩 **Strict file separation** — HTML / CSS / JS / Data are completely separate
- 🚀 **CMS-ready architecture** — data files can be replaced by an API in the future

---

## 🗂 Project Structure

```
portfolio/
│
├── index.html                  # Main HTML (structure only)
│
├── css/
│   ├── style.css               # Design tokens, layout, components
│   ├── animations.css          # All animation declarations
│   └── responsive.css          # Media queries (1024px, 768px, 480px)
│
├── js/
│   ├── theme.js                # Dark/light mode toggle
│   ├── navigation.js           # Nav scroll, active state, mobile menu
│   ├── projects.js             # Renders all dynamic content from data/
│   ├── animations.js           # Scroll reveals, typed text, GSAP setup
│   └── main.js                 # Top-level init, footer year, icon pass
│
├── data/
│   ├── projects.js             # ★ All portfolio projects live here
│   ├── skills.js               # Skill categories and individual skills
│   └── achievements.js         # Education, research, achievements, contact
│
├── assets/
│   ├── images/                 # project screenshots, profile photo
│   ├── icons/                  # custom icons if needed
│   └── documents/              # resume PDF, certificates
│
├── README.md
├── .gitignore
└── LICENSE
```

---

## 🚀 Quick Start (Local)

No build step or server required — just open the file in a browser.

```bash
# Option A — open directly
open index.html          # macOS
start index.html         # Windows
xdg-open index.html      # Linux

# Option B — use a local server (recommended for full feature support)
# With VS Code Live Server extension: right-click index.html → "Open with Live Server"

# With Python
python -m http.server 8080
# then visit http://localhost:8080

# With Node.js (npx)
npx serve .
# then visit http://localhost:3000
```

---

## ➕ How to Add a New Project

1. Open **`data/projects.js`**
2. Copy the template object (at the bottom of the file) into the `PROJECTS` array:

```js
{
  title:        "My Awesome Project",
  description:  "A brief description of what this project does and why you built it.",
  image:        "assets/images/my-project.png",   // optional screenshot
  technologies: ["JavaScript", "HTML5", "CSS3"],
  category:     "Web Development",                 // used for filter buttons
  github:       "https://github.com/YOUR_USERNAME/REPO",
  demo:         "https://your-live-demo.com",
  status:       "Completed"                        // or "In Progress" or "Planned"
}
```

3. **Save the file.** The project card appears automatically — no HTML changes needed.

**Rules:**
- Leave `github: ""` to hide the GitHub button.
- Leave `demo: ""` to hide the Live Demo button.
- Leave `image: ""` to show a placeholder icon.
- Add a new string to `category` and a new filter button appears automatically.

---

## 🔗 How to Add GitHub and Live Demo Links

Inside any project object in `data/projects.js`:

```js
github: "https://github.com/YOUR_USERNAME/REPOSITORY_NAME",
demo:   "https://your-project-url.com",
```

Both values are validated — only `http://` and `https://` URLs are rendered as buttons. All external links open in a new tab with `rel="noopener noreferrer"` for security.

---

## 🛠 How to Update Skills

Open **`data/skills.js`** and edit the `SKILLS` array:

```js
// Add a skill to an existing category:
{ category: "Programming Languages", skills: ["C", "C++", "JavaScript", "Python"] }

// Add a new category:
{
  category: "Machine Learning",
  icon:     "brain",           // any Lucide icon name from lucide.dev/icons
  skills:   ["Python", "NumPy", "TensorFlow"]
}
```

---

## 🏆 How to Add Achievements

Open **`data/achievements.js`** and add to the `ACHIEVEMENTS` array:

```js
{
  title:       "1st Place — University Hackathon 2025",
  description: "Built a real-time collaboration tool in 24 hours.",
  icon:        "trophy",        // lucide.dev/icons
  date:        "March 2025"
}
```

---

## 🎓 How to Update Education

Edit the `EDUCATION` array in **`data/achievements.js`**:

```js
{
  institution: "Your University Name",
  degree:      "B.Sc. in Computer Science",
  date:        "2024 — Present",
  detail:      "GPA: 3.8 · City, Country",
  current:     true             // shows a highlighted dot on the timeline
}
```

---

## 📬 How to Update Contact Info

Edit the `CONTACT` array in **`data/achievements.js`**:

```js
{
  label:    "Email",
  value:    "your@email.com",
  icon:     "mail",
  href:     "mailto:your@email.com",
  external: false
},
{
  label:    "GitHub",
  value:    "github.com/yourusername",
  icon:     "github",
  href:     "https://github.com/yourusername",
  external: true
}
```

---

## 🖼 How to Add a Profile Photo

1. Place your photo at `assets/images/profile.jpg` (JPG, PNG, or WebP).
2. The website loads it automatically. If the file is missing, a placeholder icon shows instead.

---

## 🌐 Deployment

### GitHub Pages (free)

```bash
# 1. Create a repository named: YOUR_USERNAME.github.io
#    (this becomes your personal GitHub Pages URL)
# OR any repo name for a project page.

# 2. Push all files to the main branch:
git init
git add .
git commit -m "Initial portfolio deploy"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/REPO_NAME.git
git push -u origin main

# 3. In GitHub → Settings → Pages → Source: Deploy from branch → main / root
# Your site will be live at: https://YOUR_USERNAME.github.io
```

### Vercel (recommended — zero config)

```bash
# Install Vercel CLI (optional)
npm i -g vercel

# From the portfolio directory:
vercel

# Or simply drag-and-drop the folder at: vercel.com/new
```

### Netlify

Drag and drop the `portfolio/` folder at [app.netlify.com/drop](https://app.netlify.com/drop).

---

## 🧰 Technology Stack

| Layer      | Technology                      |
|------------|----------------------------------|
| Markup     | HTML5 (semantic)                |
| Styling    | CSS3 (custom properties, grid)  |
| Scripting  | Vanilla JavaScript (ES5+)       |
| Icons      | [Lucide Icons](https://lucide.dev/) (CDN) |
| Animation  | GSAP 3 + ScrollTrigger (CDN, optional) |
| Fonts      | Inter + JetBrains Mono (Google Fonts) |
| Hosting    | Static — GitHub Pages / Vercel / Netlify |

---

## 📸 Screenshots

> _Add screenshots here after taking them._

| Section | Preview |
|---------|---------|
| Hero    | _(screenshot placeholder)_ |
| Projects | _(screenshot placeholder)_ |
| Skills  | _(screenshot placeholder)_ |

---

## 📝 Customization Checklist

Before publishing, replace every `[PLACEHOLDER]` in these files:

- [ ] `index.html` — `[YOUR_NAME]`, `[YOUR_GITHUB_USERNAME]`, `[YOUR_LINKEDIN_USERNAME]`, `[YOUR_EMAIL]`
- [ ] `data/achievements.js` — real email, GitHub URL, LinkedIn URL
- [ ] `data/achievements.js` — real education details
- [ ] `data/projects.js` — replace example projects with your own
- [ ] `assets/images/profile.jpg` — add your profile photo
- [ ] `README.md` — update with your real name and links

---

## 🔒 Security Notes

- No passwords, tokens, API keys, or private credentials are included.
- All external links use `rel="noopener noreferrer"`.
- URLs are validated before rendering; only `http://`, `https://`, and `mailto:` are accepted.

---

## 📄 License

MIT License — see [LICENSE](./LICENSE) for details.

---

## 🙏 Acknowledgments

- [Lucide Icons](https://lucide.dev/) — open-source icon set
- [GSAP](https://gsap.com/) — animation library (GreenSock)
- [Google Fonts](https://fonts.google.com/) — Inter & JetBrains Mono
