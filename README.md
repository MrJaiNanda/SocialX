# SocialX

https://mrjainanda.github.io/SocialX/ 


ABOVE IS THE LINK FOR THE WEBSITE IF YOU ARE READING THE README

A simple, easy-to-read social media app: sign up, post short updates, like and
comment on posts, and view profiles.

- **Frontend:** React + Vite + Tailwind CSS
- **Backend:** Node.js + Express
- **Database:** MongoDB (via Mongoose)
- **Auth:** JWT tokens + hashed passwords (bcrypt)

## Project structure

```
socialx/
  server/     Express API (auth, posts, users, reports)
  client/     React app (Vite + Tailwind)
```

## 1. Set up the database

You need a MongoDB database. The easiest options:

- **Local:** install MongoDB Community Edition and run it on the default port
  (`mongodb://127.0.0.1:27017`).
- **Cloud (free):** create a free cluster at https://www.mongodb.com/atlas and
  copy the connection string it gives you.

## 2. Run the backend

```bash
cd server
cp .env.example .env    # then edit .env with your MongoDB URI + a secret
npm install
npm run dev              # starts on http://localhost:5000
```

`.env` fields:
- `MONGO_URI` — your MongoDB connection string
- `JWT_SECRET` — any long random string, used to sign login tokens
- `PORT` — defaults to 5000
- `CLIENT_URL` — the frontend's URL, for CORS (defaults to http://localhost:5173)
- `GIPHY_API_KEY` — a GIPHY API key used by the authenticated GIF search gallery
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloudinary credentials used for profile photos, post/reply media, and chat attachments
- `EMAIL_PROVIDER` — signup email provider; defaults to `smtp`. Set to `resend` to opt into Resend HTTPS delivery.
- `GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` — Gmail API credentials used when `EMAIL_PROVIDER=gmail-api`. Configure OAuth credentials with the `https://www.googleapis.com/auth/gmail.send` scope; this sends over HTTPS and works where SMTP egress is blocked.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — SMTP settings for signup verification and password-reset emails. For Gmail, use `smtp.gmail.com:587`, `SMTP_SECURE=false`, and an App Password as `SMTP_PASS`.
- `RESEND_API_KEY`, `EMAIL_FROM` — used only when `EMAIL_PROVIDER=resend`. Verify the sender domain with Resend before sending to real recipients.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — Web Push application-server keys and contact subject for PWA notifications

Photos, videos, voice notes, and PDF chat attachments are uploaded to Cloudinary;
MongoDB stores their URL and Cloudinary public ID. Older Base64 media remains
readable, but new file attachments are uploaded as multipart form data. Images
are served with Cloudinary's automatic format and quality transformations.
Photos are limited to 8 MB, videos to 3 MB, voice notes to 2 MB, and PDF
attachments to 10 MB.

Set `GIPHY_API_KEY` in `server/.env` for local development and in the backend
service's environment variables when deployed. The key stays on the server.
Set the three Cloudinary variables in `server/.env` for local development and
in the deployed backend environment before enabling uploads. The Cloudinary
secret must never be exposed in frontend environment variables.
Configure the SMTP variables locally and on the deployed backend to enable
password resets. Render Free services block outbound SMTP on ports 25, 465,
and 587, so signup email over SMTP requires a host/plan that permits outbound
SMTP (a provider offering port 2525 may work); Gmail's standard SMTP ports are
blocked there. To send from Gmail while hosted there, configure `EMAIL_PROVIDER=gmail-api`
and the Gmail OAuth variables above. Alternatively, use Resend with a verified sender domain. Reset
codes expire after 10 minutes, can only be used once, allow five attempts, and
can be requested once per minute per account.
Generate push keys with `npx web-push generate-vapid-keys`, keep the private
key only in the backend environment, and configure all three VAPID variables
locally and on the deployed backend to enable phone/desktop notifications.
SocialX is an installable PWA (Chrome on Android/desktop, and supported home
screen browsers on iOS). Push alerts require the user to install where the
platform requires it and explicitly enable notifications. Login sessions use
the app's existing seven-day JWT lifetime.
Email verification is available to existing and new users when the SMTP
variables are configured. Email codes expire after 10 minutes, allow five
attempts, and can be requested once per minute per account. Phone verification
is not enabled yet; it can be added later with an SMS provider that does not
depend on a personal Android phone.

## 3. Run the frontend

In a separate terminal:

```bash
cd client
cp .env.example .env    # only needed if your API isn't on localhost:5000
npm install
npm run dev              # starts on http://localhost:5173
```

Open http://localhost:5173 in your browser, sign up for an account, and start posting.
Production builds use the deployed SocialX API by default and ignore localhost
`VITE_API_URL` overrides. Set `VITE_API_URL` at build time to use a different
production API; local development defaults to localhost.

## How the code is organized

**Server (`server/src`)**
- `models/` — Mongoose schemas: `User`, `Post` (with embedded comments), notifications, and reports
- `controllers/` — the actual logic for each route (register, login, create post, like, comment...)
- `routes/` — wires URLs like `/api/posts` to the right controller function
- `middleware/auth.js` — checks the login token on protected routes
- `index.js` — starts the Express server and connects to MongoDB

**Client (`client/src`)**
- `context/AuthContext.jsx` — holds the logged-in user in memory, shared across the whole app
- `api/axios.js` — one shared HTTP client that automatically attaches your login token
- `components/` — reusable pieces: `Navbar`, `PostForm`, `PostCard`, `Avatar`, `ProtectedRoute`
- `pages/` — one file per screen: `Feed`, `Login`, `Register`, `Profile`
- `App.jsx` — defines the app's routes (URLs)

## Features included

- Sign up / log in with a hashed password and a JWT session
- Reset a forgotten password using a time-limited email verification code
- Post short text updates to a public feed
- Switch between a topic-ranked For You feed and a newest-first feed containing posts from accounts you follow
- Follow and unfollow accounts, with follower and following counts on profiles
- Install SocialX as a PWA and opt in to push notifications for followed users' posts, replies and likes on your posts, and new followers
- See new replies and follower alerts as top-right in-app notifications while SocialX is open; browser push alerts are used when the app is not visible
- Switch between light and dark themes; your choice is saved on this device
- Set up to 10 feed topics; the For You feed also learns topic signals from your posts and followed accounts
- Use the responsive Settings page to manage appearance, feed topics, app installation, and push notifications
- Search people by username or display name, and search posts by their text or hashtags
- Save posts to a private Saved profile tab, with pagination
- Use clickable `#hashtags` and `@mentions`; mention notifications are sent only for newly added mentions
- Block or mute accounts, report posts/replies/accounts, and manage blocked or muted accounts in Settings
- Verify account email with expiring OTPs; an email-verified badge appears on profiles
- Like and unlike posts
- Comment on posts
- Delete your own posts
- Edit your own posts and replies with edited timestamps, and delete your own replies
- Search the GIPHY gallery, paste HTTPS GIF URLs, or add built-in stickers to posts and replies
- Add one photo or recorded voice note to a reply (photos are resized; voice notes are limited to 30 seconds and 2 MB)
- Visit any user's profile page, edit your bio, and add, change, or remove your profile photo
- Clean, high-contrast UI (dark ink text on white cards, a single blue accent
  for actions, a red accent reserved for likes/errors) with visible keyboard
  focus states
