# FriendsBook

Final Year Project — unified social networking web platform (COMSATS University Islamabad, Abbottabad Campus).

This repository currently includes **Milestone M0 (Project Foundation)** only.

## Documentation

Project documentation lives in `/docs` and planning artifacts in `/docs/planning`. Those documents are the source of truth for later milestones.

## Repository structure

```text
FriendsBook/
├── frontend/          # React + Tailwind CSS + Redux Toolkit
├── backend/           # NestJS + Mongoose (MongoDB Atlas)
├── docs/              # SRS, SDD, proposal, planning
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js 20+ (or current LTS)
- npm
- A MongoDB Atlas cluster (for database connectivity)

## Backend setup

```bash
cd backend
cp .env.example .env
# Edit .env and set MONGODB_URI to your Atlas connection string
npm install
npm run start:dev
```

Health check:

```text
GET http://localhost:3000/api/health
```

## Frontend setup

```bash
cd frontend
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173`).

## Environment variables

Configure locally in `backend/.env` (never commit secrets):

| Variable | Description |
|----------|-------------|
| `PORT` | NestJS HTTP port (default `3000`) |
| `MONGODB_URI` | MongoDB Atlas connection URI |

See `backend/.env.example` for placeholders.

## Milestone status

- **M0** — Project foundation (current)
- **M1+** — Authentication and feature modules (not implemented yet)

## Scripts

| Area | Command | Purpose |
|------|---------|---------|
| Backend | `npm run start:dev` | Start API in watch mode |
| Backend | `npm run build` | Compile NestJS |
| Frontend | `npm run dev` | Start Vite dev server |
| Frontend | `npm run build` | Production build |
