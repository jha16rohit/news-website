# LocalNewz

> सच, साहस और सरोकार

LocalNewz is a full-stack news publishing platform that combines a public news portal with a role-based newsroom. It supports the complete editorial workflow: writing and scheduling articles, publishing breaking and live coverage, moderating comments, running newsletter and advertisement flows, and monitoring audience analytics.

![React](https://img.shields.io/badge/-React-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/-Vite-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/-TypeScript-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/-Express-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/-MongoDB-47A248?logo=mongodb&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Application Workflow](#application-workflow)
- [API Overview](#api-overview)
- [Getting Started](#getting-started)
- [Available Scripts](#available-scripts)
- [Background Jobs](#background-jobs)
- [Deployment](#deployment)
- [Contributors](#contributors)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Overview

LocalNewz is organized as two independently run applications in a single repository:

- **Public news portal (`client`)** — a React single-page application where readers browse news by category, tag, topic and live coverage; read full articles; share stories; comment; track reading history; manage notifications; subscribe to the newsletter; and submit contact or advertising requests.
- **Newsroom (`backend` and protected client routes)** — an Express REST API plus separate Admin and Editor panels for managing articles, breaking news, live updates, categories, tags, topic profiles, media, comments, advertisements, site settings and audience analytics.

The platform also supports Hindi (Devanagari) headlines with transliterated URL slugs, Open Graph previews for social sharing, and an in-process scheduler for time-based publishing and advertisement expiry.

## Key Features

### Public News Portal

- Homepage with hero stories, pinned/ordered articles, a breaking-news ticker, trending tags and category showcases.
- Category and subcategory pages, tag pages, topic profiles, and API-backed live search in the navigation bar.
- Article pages with sanitized rich HTML content, featured images and captions/credits, related news, X (Twitter) embeds, and sharing to WhatsApp, X, Facebook or clipboard.
- Live events listing and live blog pages with timestamped updates, images, tweet embeds and reader polls.
- Weather widget on category pages using Open-Meteo and OpenStreetMap Nominatim, with optional browser geolocation.
- Public advertisement slots (cards and strips) served from the advertisement pool.
- Database-driven footer and Contact page content, including contact information and FAQs.

### Reader Accounts & Engagement

- Email/password registration and sign-in, plus Google Sign-In through Google Identity Services.
- Profile editing, password change, reading history and personal engagement analytics.
- Comments with replies, like/dislike reactions, reporting, and editing/deleting of own comments.
- In-app notification center for newly published articles and comment replies.
- Newsletter subscription with a welcome email and a token-based unsubscribe page at `/unsubscribe`.
- Contact messages with reply history, and advertisement inquiry submission with status tracking.

### Editorial & Administration

- Role-based access for `ADMIN` and `EDITOR` accounts, with Active/Inactive/Deleted editor states and permission-gated backend routes.
- Admin management of editor accounts and a fixed set of editor permissions: `news`, `create-news`, `breaking-news`, `live-news`, `scheduled`, `categories`, `tags`, `topic-profile`, `media-library`.
- Article management covering drafts, published, scheduled, expired, archived and deleted states; breaking news and live blogs; homepage pinning and drag-order; SEO fields; delete-now or delayed deletion; and an admin purge for expired deleted articles.
- Scheduled publishing (scheduled articles become published automatically) and scheduled ad expiry.
- Media library and image uploads to Cloudinary for articles, footer settings and advertisement requests.
- Category hierarchy with featured/showcase/active flags, tags with a trending flag, and topic profiles.
- Comment moderation with official admin replies and moderation statistics.
- Advertisement management: review inquiries, update status, publish ads to the pool with duration, renew or end campaigns.
- Footer content settings (text and image list) and Contact page settings (contact info and FAQ), plus a contact inbox with replies.
- Real-time Admin notification center covering breaking news, upcoming scheduled posts, new comments, flagged comments, traffic spikes and trending articles.
- Analytics dashboard with KPIs, traffic charts, top articles and user insights, plus an admin analytics CSV export endpoint; editors get a dashboard scoped to their own performance.
- Admin/Editor password recovery via an OTP flow (email through Resend; SMS through optional MSG91 integration).

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 7, React Router 7, Context API, Recharts, Framer Motion, Lucide React, React Icons, react-hot-toast, Socket.IO Client |
| Backend | Node.js, TypeScript, Express 5, Socket.IO, Mongoose 9 / MongoDB, `jsonwebtoken`, bcryptjs, `sanitize-html`, `slugify`, `node-cron` |
| Media & Messaging | Cloudinary (via Multer memory uploads), Resend, `web-push` (Web Push) |
| Auth & External APIs | Google Identity Services / `google-auth-library`, MSG91 (optional SMS OTP), Open-Meteo, OpenStreetMap Nominatim |
| Tooling & Hosting | ESLint, Vite build, TypeScript compiler, Vercel serverless functions and edge middleware for client share previews |

## System Architecture

LocalNewz is a decoupled client/server application:

- **Client SPA (`client/`)** — React + Vite application. It calls the backend REST API under `/api` using a shared fetch client, handles reader auth state through `AuthContext`, polls reader notifications, renders admin charts with Recharts, and uses Socket.IO for real-time admin notifications. In development, Vite proxies `/api` to the local backend on port `5001`.
- **Backend API (`backend/`)** — Express 5 server with Mongoose models for users, news, categories, tags, comments, analytics, advertisements, newsletters, notifications, contact messages and settings. It exposes REST routes, initializes Socket.IO on the same HTTP server, runs in-process cron jobs, and serves static files from `/uploads`.
- **Authentication** — Two independent auth systems:
  - **Admin/Editor accounts** authenticate via email or User ID and password. Tokens are JWTs sent as `Authorization: Bearer` headers and kept in per-tab `sessionStorage`, so Admin and Editor sessions remain independent per browser tab.
  - **Site readers** register/login with email and password or Google Sign-In. The backend issues a JWT (also set as an `httpOnly` `site_token` cookie) accepted either as a Bearer token or cookie on reader routes.
- **Media and email** — Images are uploaded to Cloudinary through Multer middleware. Resend sends OTP, welcome/newsletter, contact and advertisement emails. Backend Web Push endpoints store browser subscriptions and are paired with a client service worker (`client/public/sw.js`).
- **Share previews** — The client includes Vercel serverless functions (`client/api/`) and edge middleware (`client/middleware.ts`). Social crawlers requesting `/news/:slug` are rewritten to `/api/article-og`, which proxies to the backend `/share/news/:slug` route. The backend returns article-specific Open Graph/Twitter HTML to crawlers and a `302` redirect to the frontend article for human visitors. `client/vercel.json` also rewrites `/share/news/:slug` to the share function and routes all other paths to the SPA `index.html`.
- **Scheduling and real-time work** — The backend runs an in-process cron scheduler, a daily cleanup job, a notification scanner and Socket.IO rooms for admin notifications.

## Project Structure

```text
news-website/
├── backend/
│   ├── src/
│   │   ├── config/          # MongoDB and Cloudinary configuration
│   │   ├── constants/       # Editor permission definitions
│   │   ├── controllers/     # Route handlers by domain
│   │   ├── middleware/      # JWT auth, role/permission checks, uploads
│   │   ├── models/          # Mongoose schemas
│   │   ├── routes/          # Express route definitions
│   │   ├── services/        # Advertisement pool and cleanup services
│   │   ├── socket/          # Socket.IO analytics and notification handlers
│   │   ├── types/           # Type declarations
│   │   ├── utils/           # Token, push and image helpers
│   │   ├── app.ts           # Express app and route registration
│   │   ├── scheduler.ts     # Scheduled publishing and ad expiry
│   │   └── server.ts        # Server bootstrap, Socket.IO and daily cron
│   ├── package.json
│   └── tsconfig.json
├── client/
│   ├── api/                 # Vercel serverless functions (share/OG proxy, health)
│   ├── public/              # Static assets and push service worker
│   ├── src/
│   │   ├── api/             # Frontend API clients
│   │   ├── components/
│   │   │   ├── Admin/       # Admin and Editor panel UI
│   │   │   ├── Common/      # Shared components (e.g., Twitter embed)
│   │   │   ├── UI/          # Small reusable UI pieces
│   │   │   └── User/        # Public site UI
│   │   ├── context/         # Reader auth context
│   │   ├── hooks/           # Analytics, notifications, push hooks
│   │   ├── routes/          # Route protection
│   │   ├── types/           # TypeScript types
│   │   ├── utils/           # API base, sharing, timezone and status helpers
│   │   ├── App.tsx          # Route map
│   │   └── main.tsx         # Entry point
│   ├── middleware.ts        # Vercel edge middleware for social crawlers
│   ├── vercel.json          # SPA and share-route rewrites
│   ├── vite.config.ts
│   └── package.json
├── LICENSE
└── README.md
```

## Application Workflow

### Editorial publishing workflow

1. An Admin or Editor signs in and is routed to the Admin or Editor panel based on role and permissions.
2. An article is created with a category, content, optional tags, SEO metadata, featured image and article type (standard, breaking or live). Content is sanitized server-side and images are stored on Cloudinary.
3. The article is saved as a draft, published immediately, or scheduled. Breaking and live articles support additional states, live updates, embedded tweets and polls.
4. On publication (immediate or scheduled), the backend dispatches reader in-app notifications and newsletter/push notifications to subscribers.
5. Admins/Editors track performance through analytics views, monitor the notification center, and moderate comments and advertisements.

### Reader workflow

1. Readers browse the homepage, categories, tags, topic pages, live events and search results. Article pages send page-view and read-time events to the analytics API.
2. Readers can sign in with email/password or Google, update their profile, view reading history and personal analytics, and manage their comments.
3. Signed-in readers participate in comments and reactions, receive in-app notifications, subscribe to the newsletter, contact the team, and submit advertising inquiries.
4. Sharing uses the public frontend URL. Social crawlers receive Open Graph HTML from the share preview pipeline, while human visitors are redirected to the article page.

### Advertisement workflow

1. A signed-in reader submits an advertisement inquiry with details and an optional image.
2. Admins receive an email notification about the inquiry, review it, and either reject it or publish it as an ad with a duration.
3. Active ads are served through the public advertisement pool and rendered in available homepage, category and article slots.
4. The scheduler expires ads past their expiry date; admins can end or renew ads at any time. Pending inquiries older than 30 days are cleaned up by a daily job along with their Cloudinary images.

### Contact workflow

1. Signed-in readers send messages through the Contact page (contact settings and FAQs are loaded from the backend).
2. Admins read messages, reply from the admin panel, and mark or delete messages as needed.
3. Readers can view their message history and replies when signed in.

## API Overview

All API routes are mounted under `/api` by the Express app, except the share preview route.

| Area | Base path | Purpose |
| --- | --- | --- |
| Admin/Editor auth | `/api/auth` | Register (creates an Editor), login, logout, profile, password change, OTP-based password reset |
| Admin user management | `/api/admin/users` | Admin-only CRUD, permissions and status updates for Editor accounts |
| Reader accounts | `/api/users` | Register, login, Google sign-in, profile, password change, read/share tracking, reading history, personal analytics |
| News | `/api/news` | Public published feeds and article endpoints, admin CRUD, homepage order/pin, live updates, polls, breaking controls, media library |
| Categories, Tags, Topic Profiles | `/api/categories`, `/api/tags`, `/api/topic-profiles` | Public reads plus protected management routes |
| Comments | `/api/comments`, `/api/admin/comments` | Reader comments, replies, reactions, reports; admin moderation, stats and official replies |
| Analytics | `/api/analytics`, `/api/admin/analytics`, `/api/analytics/editor` | Public tracking endpoints, admin analytics, editor-scoped analytics, CSV export |
| Advertisements | `/api/advertisement`, `/api/advertisement-pool` | Inquiries, published ad management, public ad pool |
| Newsletter | `/api/newsletter` | Subscribe, unsubscribe and token redirect |
| Live Events | `/api/live-events` | Public live events plus protected management |
| Notifications | `/api/notifications`, `/api/user-notifications` | Admin notification center and reader notifications |
| Push subscriptions | `/api/push` | Web Push public key and subscription storage endpoints |
| Contact | `/api/contact` | Contact settings/FAQs, reader messages, admin inbox and replies |
| Footer settings | `/api/footer-settings` | Public footer content; protected updates and image management |
| Share previews | `/share/news/:slug` | Open Graph HTML for crawlers or redirect for human visitors |

## Getting Started

### Prerequisites

- Node.js and npm (no Node version is pinned in the repository)
- A MongoDB database
- A Cloudinary account for image uploads
- A Resend account for email delivery
- Optional: Google Sign-In setup for reader Google authentication
- Optional: MSG91 account for SMS OTP delivery

### 1. Clone the repository

```bash
git clone https://github.com/jha16rohit/news-website.git
cd news-website
```

### 2. Set up the backend

```bash
cd backend
npm install
npm run dev
```

The backend listens on `http://localhost:5001` by default.

### 3. Set up the frontend

In a new terminal:

```bash
cd client
npm install
npm run dev
```

Vite serves the portal at `http://localhost:5173`.

### 4. Create the first Admin account

The repository does not include a seed script or an initial Admin bootstrap command. The public `/api/auth/register` endpoint creates an `EDITOR` account. To access the Admin panel, either:

- register an account through the API and then update its `role` to `"ADMIN"` in the `users` collection in MongoDB, or
- insert an Admin user document directly with a bcrypt-hashed password, `role: "ADMIN"`, `status: "Active"` and a unique `userId` and `email`.

### 5. Access the application

- Public site: `http://localhost:5173`
- Admin panel routes: `/admin` (protected)
- Editor panel routes: `/editor` (protected)
- The Admin login route is defined in `client/src/App.tsx`

## Available Scripts

### Backend (`backend/`)

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API in watch mode with `ts-node-dev` from `src/server.ts` |
| `npm run build` | Compile TypeScript sources to `dist/` |
| `npm start` | Run the compiled server from `dist/server.js` |
| `npm test` | Placeholder script; no automated test suite is configured |

### Frontend (`client/`)

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Run TypeScript checks (`tsc -b`) and build to `dist/` |
| `npm run lint` | Run ESLint over the project |
| `npm run preview` | Preview the production build locally |

## Background Jobs

The backend runs these in-process jobs while the server is alive:

| Job | Schedule | Behavior |
| --- | --- | --- |
| Publishing and ad-expiry scheduler | Every minute | Publishes `SCHEDULED` articles whose `scheduledAt` is due and marks active published ads past `expiresAt` as expired |
| Notification scanner | Every 30 seconds | Detects breaking news, upcoming scheduled articles, new and flagged comments, traffic spikes and trending articles; upserts deduplicated notifications and pushes new ones to Admin clients over Socket.IO |
| Pending inquiry cleanup | Daily at 02:00 (server time) | Deletes pending advertisement inquiries older than 30 days and removes their Cloudinary images |

Because these jobs and Socket.IO run in-process, the backend should be deployed as a long-running Node.js service rather than a serverless function.

## Deployment

### Backend

- Deploy `backend/` to any Node.js host that supports long-running processes (for example a VPS, container, or PaaS). No backend hosting configuration file is included in the repository.
- Build with `npm run build` and start with `npm start`.
- Ensure the MongoDB deployment is reachable from the host.

### Frontend (Vercel)

The client includes Vercel configuration files:

- `client/vercel.json` — rewrites `/share/news/:slug` to the share serverless function and routes all other paths to `/index.html` for client-side routing.
- `client/middleware.ts` — Vercel Edge Middleware that rewrites social-crawler requests for `/news/:slug` to `/api/article-og` so crawlers receive article-specific Open Graph HTML.
- `client/api/` — serverless functions for the Open Graph proxy, the same-origin share proxy and health checks.

Configure the Vercel project with:

- Root directory: `client`
- Build command: `npm run build`
- Output directory: `dist`

## Contributors

- **Rohit Jha** — project author and maintainer (Copyright holder per [LICENSE](LICENSE))

Contributions are welcome through issues and pull requests. See the repository commit history for all contributors.

## Acknowledgements

Built with and grateful for the open-source community behind React, Vite, Express, MongoDB/Mongoose, Socket.IO, Cloudinary, Resend, Recharts, Framer Motion, Lucide, Google Identity Services, MSG91, Open-Meteo and OpenStreetMap Nominatim.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for the full license text.

Copyright (c) 2026 Rohit Jha
