# Saim Islam — Personal Developer Portfolio

A personal portfolio for visitors and a private, single-admin dashboard. The public site has no visitor accounts or registration. Portfolio content and contact messages are stored in SQLite; the frontend is plain HTML, CSS, and JavaScript.

## Features

- Public home, about, skills, projects, education, research interests, achievements, and contact form.
- Project category filters, screenshots, technology tags, repository/demo links, featured ordering, and draft/published state.
- Private admin dashboard for profile, projects, skills, education, research, achievements, and contact messages.
- Contact messages are validated, rate-limited, saved in the database, and optionally emailed through SMTP.
- Admin-only image uploads with size, MIME, and file-signature checks.
- Single-owner password authentication, bcrypt password hashes, SQLite-backed sessions, CSRF checks, secure cookies, rate limits, and security headers.
- Database and uploads are not committed. No secrets are stored in frontend code.

## Requirements

- Node.js 22.13 or newer and npm.
- For email notifications: an SMTP account and its credentials (optional).

## Local setup

Run these commands from the repository root in PowerShell:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set a random `SESSION_SECRET` of at least 32 characters. For example:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Copy the output into `.env`. The development server creates the SQLite database and initial portfolio content on first launch.

Create the one permitted admin account. Use a unique password with at least 12 characters:

```powershell
$env:ADMIN_EMAIL = "you@example.com"
$env:ADMIN_PASSWORD = "use-a-unique-password-of-at-least-12-characters"
npm run admin:create
Remove-Item Env:ADMIN_PASSWORD
Remove-Item Env:ADMIN_EMAIL
```

The setup command refuses to create another admin once one exists. There is no public registration or password-reset endpoint.

Start the app:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000) for the public site. Sign in at [http://localhost:3000/admin/login](http://localhost:3000/admin/login); successful login opens the protected [http://localhost:3000/admin](http://localhost:3000/admin) dashboard. Direct unauthenticated visits to `/admin` redirect to `/admin/login`. Use the email and password supplied during admin setup.

For iterative development, use `npm run dev`. The app uses the `PORT` environment variable (3000 by default).

## Managing content

1. Sign in at `/admin`.
2. Select **Projects**, add a project, and optionally upload its screenshot.
3. Keep **Published** unchecked to save a draft. Check it to show the project publicly. Changes are read from the database, so refresh the public page to see updates.
4. Manage the profile and contact links under **Profile**; visitors only see public contact details entered there.
5. Add and organize skills, education, research interests, research projects, publications, and achievements from their respective dashboard sections. Use the publication controls to keep drafts off the public site; achievement entries can include uploaded certificate images.
6. Read, mark read/unread, or delete incoming messages under **Messages**.

All content edits are stored in SQLite, not browser storage. Uploaded images must be JPG, PNG, WebP, or GIF and no larger than 5 MB. Uploaded media remains private unless linked from a published public entry.

## Email notifications

Contact submissions are stored even when email is unconfigured or unavailable. For optional SMTP delivery, set the following server-side environment variables in `.env`:

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
SMTP_FROM=Portfolio <no-reply@example.com>
ADMIN_EMAIL=your-notification-address@example.com
```

Use the SMTP provider's recommended port and TLS setting; never put SMTP credentials in frontend files or commit `.env`. Email delivery errors are logged by the server, while the visitor still receives confirmation that the message was saved.

## Database and files

- SQLite migrations: `server/migrations/`.
- Default content database: `data/portfolio.sqlite`.
- Admin sessions: SQLite `sessions` table in the same database.
- Uploaded public portfolio images: `uploads/` by default (`UPLOAD_DIR` can point to persistent storage).

The database and uploaded files are excluded from Git. Back up the SQLite database and upload directory. For deployment, set `UPLOAD_DIR` to persistent disk storage or move to managed PostgreSQL/object storage if the host does not provide persistent local disks. Never expose the database file or session store through a static file server.

## API reference

All API routes are same-origin. JSON APIs return `{ "error": "..." }` on failure.

| Method | Route | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/public` | Public | Published projects and public portfolio content |
| `GET` | `/api/csrf` | Public | Create/read the session CSRF token |
| `POST` | `/api/contact` | Public + CSRF | Validate, rate-limit, and store a visitor message |
| `POST` | `/api/admin/login` | Public + CSRF + rate limit | Admin login |
| `POST` | `/api/admin/logout` | Admin + CSRF | End the admin session |
| `GET` | `/api/admin/session` | Public | Report whether this browser has an admin session |
| `GET` | `/api/admin/overview` | Admin | Dashboard counts |
| `GET` | `/api/admin/profile` | Admin | Read profile for editing |
| `PUT` | `/api/admin/profile` | Admin + CSRF | Update profile |
| `GET`, `POST` | `/api/admin/projects`, `/skills`, `/education`, `/research`, `/achievements` | Admin (+ CSRF for writes) | List or create entries |
| `PUT`, `DELETE` | `/api/admin/:collection/:id` | Admin + CSRF | Update or delete a content entry |
| `GET` | `/api/admin/messages` | Admin | List messages |
| `PATCH`, `DELETE` | `/api/admin/messages/:id` | Admin + CSRF | Mark a message read/unread or delete it |
| `POST` | `/api/admin/upload` | Admin + CSRF | Upload a portfolio image |

Admin write requests use the session cookie and send the token in the `X-CSRF-Token` header. The dashboard handles this automatically.

## Tests

```powershell
npm test
npm run check
```

The integration test creates a temporary database and admin, exercises login/logout and protected routes, edits portfolio entries, checks publication sync and restart persistence, verifies private/public image access, and tests contact-message handling.

## Deployment

Deploy this as a Node.js web service (not as a static-only GitHub Pages site):

1. Push the repository to your personal GitHub repository. Do not commit `.env`, databases, uploads, or real secrets.
2. Choose a Node host that supports Express and persistent storage, such as a VPS or a platform with a persistent disk. A static host alone cannot run the API or save messages.
3. Configure `NODE_ENV=production`, `PORT` as required by the host, a strong persistent `SESSION_SECRET`, `DATABASE_FILE`, and `UPLOAD_DIR` on persistent storage.
4. Configure HTTPS at the host/proxy; production cookies are marked `Secure`.
5. Set optional SMTP variables as described above.
6. Deploy/install dependencies, then run `npm run admin:create` once with `ADMIN_EMAIL` and `ADMIN_PASSWORD` set in the server's secure environment. Remove the password variable after setup.
7. Start with `npm start`; verify the public site, `/admin`, contact submission, and persistent database/uploads after a restart.
8. Back up the database and uploaded images. Do not deploy this SQLite configuration on ephemeral disk.

For a larger or multi-instance deployment, migrate the schema and data to PostgreSQL and use durable object storage for images. The current app is intentionally a personal, single-admin site rather than a multi-user product.

## Personal information

The initial profile includes only the information provided: Saim Islam, first-year Computer Science and Engineering student at CUET, with interests in C, C++, JavaScript, web development, software engineering, and research. No projects, awards, professional experience, school details, or publications are prefilled. Add or edit content through the private dashboard.
