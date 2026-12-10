# Saim Islam — Personal Developer Portfolio

A personal portfolio with a private, single-admin dashboard. The public site has no visitor accounts or registration. The Node.js/Express backend stores portfolio data and sessions in PostgreSQL and stores uploaded images in a private Supabase Storage bucket.

## Features

- Public home, about, skills, projects, education, research, achievements, and contact form.
- Private admin dashboard for profile, projects, skills, education, research, achievements, and contact messages.
- Contact messages are validated, rate-limited, stored in PostgreSQL, and optionally emailed through SMTP.
- Admin-only image uploads with size, MIME, and file-signature checks.
- Bcrypt password hashes, PostgreSQL-backed sessions, CSRF checks, secure cookies, rate limits, and security headers.
- Public image references are served through the same-origin `/uploads/:filename` route. Unpublished and unreferenced uploads remain private.

## Requirements

- Node.js 22.13 or newer and npm.
- A PostgreSQL database and a Supabase Storage bucket.
- For optional email notifications: an SMTP account.

## Local setup

1. Copy the example environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Create a Supabase project and a **private** Storage bucket as described under [Supabase setup](#supabase-setup). Add the database URL, Supabase URL, and server-only service role key to `.env`. Never commit `.env` or paste these values into chat.
3. Generate a session secret locally:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

   Put the output in `.env` as `SESSION_SECRET`. Keep it unchanged between deployments so existing sessions remain valid. If importing SQLite sessions, use the secret that signed the original session cookies; otherwise users must log in again.
4. Install dependencies and start the application:

   ```powershell
   npm install
   npm start
   ```

   On first startup, PostgreSQL migrations run and missing initial profile/skills/education/research content is seeded. The process listens on `PORT` (3000 by default).
5. To create the first admin locally, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the process environment, then run `npm run admin:create`. Use a unique password with at least 12 characters. The command refuses to overwrite an existing admin and records setup as complete.

Open [http://localhost:3000](http://localhost:3000) for the public site and [http://localhost:3000/admin/login](http://localhost:3000/admin/login) for the dashboard. For iterative development, use `npm run dev`.

## Managing content

Sign in at `/admin`, then manage the profile and contact links, projects, skills, education, research, achievements, and contact messages. Draft projects, research, and achievements remain hidden from the public API. Content is served from PostgreSQL, so dashboard changes are reflected in the public site.

Images must be JPG, PNG, WebP, or GIF and no larger than 5 MB. Supabase Storage objects are kept in a private bucket. The application serves profile images and published project/achievement images publicly through `/uploads/:filename`; other uploaded images require an admin session. An image can be deleted only after it is no longer referenced by the profile or any project/achievement.

## Supabase setup

1. Create a Supabase project and keep its database password private.
2. In the Supabase dashboard, open **Connect** and copy the **Session pooler** connection string (port `5432`) for Render Free. Render Free services use IPv4 outbound networking; the Session pooler is the recommended connection option. Keep `sslmode=require` in the connection string.
3. In **Storage**, create a bucket named `portfolio-media` and leave **Public bucket** disabled. Do not add a public read policy. The backend uses the service role key to access the bucket; the key bypasses Storage RLS and must stay server-side.
4. Copy the project URL and the service role key from the Supabase project API settings into `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Do not use the service role key in frontend code, HTML, or public environment variables.
5. Set `SUPABASE_STORAGE_BUCKET=portfolio-media`.

The app verifies at startup that the configured Storage bucket exists and is private, then applies PostgreSQL migrations. It does not create buckets automatically; create the private bucket before deploying. Supabase Free has storage, database, and inactivity limits that can change. Its published limits currently include a 500 MB database and 1 GB file storage, and inactive projects can pause after about a week; confirm the latest terms on [Supabase pricing](https://supabase.com/pricing) and [database connection documentation](https://supabase.com/docs/guides/database/connecting-to-postgres) before relying on a free project.

## Environment variables

Required for the application:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string; use the Supabase Session pooler for Render Free. |
| `SESSION_SECRET` | Random session-signing secret, at least 32 characters. Keep stable between deploys. |
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Storage key. Never expose or log it. |
| `SUPABASE_STORAGE_BUCKET` | Private Storage bucket name, normally `portfolio-media`. |
| `PORT` | Render-provided web service port; defaults to `3000` locally. |
| `NODE_ENV` | Set to `production` on Render. Production requires TLS for PostgreSQL and HTTPS for Supabase. |

`ADMIN_SETUP_TOKEN` is optional and should only be configured temporarily when creating the first admin on a remote host without Shell access. SMTP variables are optional. `TEST_DATABASE_URL` and `TEST_SUPABASE_*` are for integration tests only; use a dedicated disposable database and bucket, never production.

## SQLite data migration

The existing SQLite database is not deleted or changed by the importer. Back up `data/portfolio.sqlite` and its matching `uploads` directory before beginning. The PostgreSQL target must be empty. Create/configure the Supabase project and private bucket first, then set the target `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET` in a local, uncommitted `.env`.

Run the importer from the repository root in PowerShell, replacing the source paths with your local paths:

```powershell
npm install
npm run import:sqlite -- "C:\Users\YourName\Documents\Profile\data\portfolio.sqlite" "C:\Users\YourName\Documents\Profile\uploads"
```

The importer:

- opens SQLite in read-only mode and never modifies or deletes the source;
- runs PostgreSQL migrations and refuses to import if any target application table already contains data;
- preserves admin hashes, profile/content/message/media records and their IDs, and advances PostgreSQL identity sequences;
- copies files referenced by the SQLite `media` table to Storage without overwriting existing objects;
- migrates PostgreSQL sessions and SQLite migration history. Existing browser sessions remain usable only if the deployed `SESSION_SECRET` is the same secret used to sign those cookies; otherwise users must sign in again;
- records the one-time setup marker when an existing admin is imported.

Do not run an import against a database containing data you need. If Storage uploads succeed but a later import step fails, the importer will not overwrite or automatically delete those uploaded objects; inspect the dedicated bucket and remove only confirmed orphan objects before retrying. Do not delete the source SQLite database.

## Testing

```powershell
npm run check
npm test
```

The standard test run checks syntax, SMTP TLS requirements, image signatures, mocked private Storage behavior, importer parsing, PostgreSQL migration sequencing, and that setup credentials are absent from frontend sources. End-to-end PostgreSQL/Supabase integration tests are skipped unless all `TEST_DATABASE_URL`, `TEST_SUPABASE_URL`, `TEST_SUPABASE_SERVICE_ROLE_KEY`, and `TEST_SUPABASE_STORAGE_BUCKET` variables are set. The test database role must be able to create schemas. Integration tests create and remove a uniquely named schema and upload/delete test objects; use only a disposable database and a separate private test bucket. A skipped provider test is not evidence that a live provider connection works.

## Render deployment

The Express application can run on Render Free, but its local filesystem is ephemeral and the service spins down after inactivity. Render documents that local files are lost on restarts, redeploys, and spin-down, and Free web services cannot attach persistent disks. Do not store SQLite data, sessions, or uploads on Render. PostgreSQL stores application records and sessions; Supabase Storage stores uploaded images, so those services are external to the Render filesystem and survive Render restarts/redeployments/spin-down. The overall availability and retention still depend on the Supabase plan: a paused or removed Supabase project is not a permanent backup. Keep independent database and Storage backups; the Free plan's backup options are limited and may change. Render Free Postgres is also temporary and expires after 30 days.

See the current [Render Free plan limits](https://render.com/docs/free), [Render Postgres documentation](https://render.com/docs/postgresql-creating-connecting), and [Supabase pricing](https://supabase.com/pricing) before choosing a plan.

### Configure and deploy

1. Create/configure Supabase and its private `portfolio-media` bucket using the steps above.
2. In Render, create a **Web Service** from this GitHub repository.
3. Set the build command to `npm install` and the start command to `npm start`.
4. In Render's private **Environment** settings, add `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET=portfolio-media`. The database URL must use TLS (`sslmode=require` or stricter). Do not set `DATABASE_FILE` or `UPLOAD_DIR`.
5. Generate `SESSION_SECRET` locally with:

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

   Paste it directly into Render's private environment settings. Never commit it, place it in frontend code, or paste it into chat.
6. If importing, complete and verify the import before pointing the live service at the target database. If the target has an imported admin, do not enable `ADMIN_SETUP_TOKEN`.
7. Deploy. The application applies PostgreSQL migrations before listening on Render's `PORT`. Check the Render logs for startup success; logs intentionally do not include database credentials or setup tokens.

### Create the first admin without Render Shell

Use this only when the target database has no admin. Generate a random token locally in PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$setupToken = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
$rng.Dispose()
$setupToken
```

In Render's private Environment settings, temporarily set `ADMIN_SETUP_TOKEN` to that output. Do not use the session secret as the setup token. Deploy and wait until the service is live.

In PowerShell, run this script and enter the setup token and password only at the secure prompts. Choose a password at least 12 characters long and no more than 72 UTF-8 bytes (bcrypt's supported input limit):

```powershell
function Read-SecretText([string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$base = 'https://my-profile-hiso.onrender.com'
$token = Read-SecretText 'Temporary setup token'
$password = Read-SecretText 'New admin password (12+ characters)'
$email = Read-Host 'Admin email'
$webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
  $csrf = Invoke-RestMethod -Uri "$base/api/csrf" -WebSession $webSession
  $body = @{ email = $email; password = $password } | ConvertTo-Json -Compress
  $result = Invoke-RestMethod -Uri "$base/api/admin/setup" -Method Post `
    -WebSession $webSession -ContentType 'application/json' `
    -Headers @{ 'X-CSRF-Token' = $csrf.token; 'X-Admin-Setup-Token' = $token } -Body $body
  $result | Select-Object ok, email
}
finally {
  $token = $null
  $password = $null
  $body = $null
}
```

Immediately remove `ADMIN_SETUP_TOKEN` from Render's Environment settings and save the change. The service will redeploy; PostgreSQL retains the admin and sessions, provided `SESSION_SECRET` remains unchanged. Then open `https://my-profile-hiso.onrender.com/admin/login` and sign in. Setup requires CSRF and a rate limit, creates exactly one admin in a transaction, and is unavailable if the token is absent or if an admin/setup marker already exists. Never leave the setup token configured after success.

## API reference

All API routes are same-origin. JSON APIs return a safe `{ "error": "..." }` response on failure.

| Method | Route | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/public` | Public | Published portfolio content |
| `GET` | `/api/csrf` | Public | Create/read the session CSRF token |
| `POST` | `/api/contact` | Public + CSRF + rate limit | Store a visitor message |
| `POST` | `/api/admin/login` | Public + CSRF + rate limit | Admin login |
| `POST` | `/api/admin/setup` | Temporarily enabled + setup token + CSRF + rate limit | Create the first admin only |
| `POST` | `/api/admin/logout` | Admin + CSRF | End the admin session |
| `GET` | `/api/admin/session` | Public | Report whether this browser has an admin session |
| `GET` | `/api/admin/overview` | Admin | Dashboard counts |
| `GET`, `PUT` | `/api/admin/profile` | Admin (+ CSRF for writes) | Read/update profile |
| `GET`, `POST` | `/api/admin/projects`, `/skills`, `/education`, `/research`, `/achievements` | Admin (+ CSRF for writes) | List/create content |
| `PUT`, `DELETE` | `/api/admin/:collection/:id` | Admin + CSRF | Update/delete content |
| `GET` | `/api/admin/messages` | Admin | List contact messages |
| `GET` | `/api/admin/messages/:id/replies` | Admin | Read reply history for a contact message |
| `POST` | `/api/admin/messages/:id/replies` | Admin + CSRF + rate limit | Send a reply to the address stored on that message |
| `PATCH`, `DELETE` | `/api/admin/messages/:id` | Admin + CSRF | Mark a message read/unread or delete it |
| `POST` | `/api/admin/upload` | Admin + CSRF | Upload an image to private Storage |
| `DELETE` | `/api/admin/upload/:filename` | Admin + CSRF | Delete an uploaded image only when unreferenced |
| `GET` | `/uploads/:filename` | Public if referenced by public content; otherwise admin | Serve Storage image through the app |

## Email notifications

Contact submissions are stored even when email is unconfigured or unavailable. For optional SMTP delivery, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `ADMIN_EMAIL` as server-side environment variables. With `SMTP_SECURE=false` (typically port 587), the application requires STARTTLS and fails closed if TLS is unavailable; use `SMTP_SECURE=true` only for implicit TLS (typically port 465). Never put SMTP credentials in frontend files or commit `.env`.

Admin replies use the configured `SMTP_FROM` sender and the recipient address saved with the original contact message; the browser cannot select a recipient. `SMTP_FROM` must be a single valid email address configured and verified with your SMTP provider. Replies are stored in `contact_message_replies` with sent/failed status, independently of the original contact message. Older messages have no ownership-verification flow, so replies require a syntactically valid stored address rather than proof of mailbox ownership.

## Personal information

The initial profile includes only the information provided: Saim Islam, first-year Computer Science and Engineering student at CUET, with interests in C, C++, JavaScript, web development, software engineering, and research. No projects, awards, professional experience, school details, or publications are prefilled. Add or edit content through the private dashboard.
