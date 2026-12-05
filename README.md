# GameVault

A responsive PC-game discovery catalog with:
- Public game catalog, search, category filters and detail views
- User registration and sign-in
- Admin dashboard to add, edit and delete game listings
- Cover image upload (JPG, PNG, WEBP, GIF; 5 MB max)
- SQLite database and persistent sessions
- Optional official website and authorized download links

## Requirements
- Node.js 18 or newer
- npm

## Run locally
1. Extract the project folder.
2. Open a terminal in the project folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env`.
5. Change `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env`.
6. Start:
   ```bash
   npm start
   ```
7. Visit http://localhost:3000

The first run creates the admin account using the environment variables. The default values are for local development only. Change them before deploying.

## Admin use
Open the site, click **Admin**, and sign in with the configured admin email and password. Use the dashboard form to add games. Uploaded cover images are stored in `uploads/`; database and sessions are stored in `data/`.

## Deployment notes
- Use a Node.js host that supports persistent disk storage.
- Set `NODE_ENV=production`, a strong `SESSION_SECRET`, and secure environment variables.
- Serve behind HTTPS.
- Back up `data/gamevault.sqlite` and `uploads/`.
- For multi-instance hosting, replace SQLite sessions/database with shared managed services.
- Add CSRF protection, email verification, password reset, moderation and an explicit privacy policy before opening public registration at scale.
- Use only artwork and game files you own or are licensed to distribute. The project does not include pirated game files or unauthorized mirrors.

## Deploy on Render

This repository includes `render.yaml`. Push the project to a GitHub repository, then in Render choose **New → Blueprint** and connect that repository. Render will read the Blueprint and request the admin email and password. The Blueprint uses a paid Starter web service with a 1 GB persistent disk because SQLite data and uploaded covers must survive deploys and restarts. The app stores its database, session store and uploaded covers under `/var/data`.

Do not use the default admin password in production. Keep secrets in Render environment variables, not in GitHub. Render free web services have an ephemeral filesystem; using one with this SQLite/upload setup risks losing data after restarts or deploys.
