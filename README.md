# QueueForge

**A background job system. Send slow work (AI, images, emails) to a queue and watch it finish, live.**

[![Backend CI](https://github.com/NitishPalyal/QueueForge/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/NitishPalyal/QueueForge/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/NitishPalyal/QueueForge/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/NitishPalyal/QueueForge/actions/workflows/frontend-ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-Redis-DC382D?logo=redis&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)

### 🔗 Live demo: [queue-forge-ten.vercel.app](https://queue-forge-ten.vercel.app/)

> **Good to know:** the demo runs on free hosting, so the first load can take about a minute while the server wakes up. Email jobs send **real emails**, so use your own address. Creating jobs is limited to 5 per minute.

**Try it in 1 minute**

1. Create a free account.
2. Open **Create Job**, pick **AI Response**, type a prompt and submit.
3. Open **All Jobs** and watch the status change by itself: `pending` → `active` → `completed`.

![QueueForge - All Jobs page](docs/images/jobs.png)

## What is QueueForge?

Some work is slow: asking an AI, resizing an image, sending an email. If the API waits for it, the user waits too. If the server crashes, the work is lost.

QueueForge puts that work in a **queue**. The API saves the job and answers straight away. **Workers** do the slow part in the background. The dashboard shows the status of every job, live.

## What can it do?

| Job type | What the worker does |
|---|---|
| **AI response** | Sends your prompt to Google Gemini and saves the answer. If a call fails, it tries the next model, and then falls back to Groq. |
| **Image** | Resizes the image (max 1920 px) and converts it to WebP. Both files are stored in Backblaze B2. |
| **Email** | AI writes the subject and the HTML. A second job sends it with Gmail. |

Also:

- **Batch flows**: chain 2 or 3 jobs (image, AI, email) so they run one after another.
- **Live status**: updates reach the browser with Socket.io. No refresh needed.
- **Private by user**: you only see your own jobs and batches. Live updates go only to the owner of the job.
- **Retries**: a failed job is tried up to 3 times, and waits longer each time (exponential backoff). You can also retry or delete a job from the dashboard.
- **No duplicates**: every job has a unique idempotency key.
- **Priorities** and **rate limits** (the rate-limit counters are stored in Redis).
- **Sign in** with JWT. Passwords are hashed with Argon2.
- **Docker and CI**: Dockerfiles, Docker Compose and GitHub Actions are included.

## Screenshots

| Batch Flows | Dashboard |
|---|---|
| ![Batch flows](docs/images/batch.png) | ![Dashboard](docs/images/dashboard.png) |

## How it works

```mermaid
flowchart LR
    Browser["React dashboard"] -->|"1. create job"| API["Express API"]
    API -->|"2. save row as pending"| DB[("PostgreSQL")]
    API -->|"3. add to queue"| Redis[("Redis<br/>BullMQ queues:<br/>ai, image, mail")]
    Redis -->|"4. worker takes job"| Workers["Workers<br/>AI, Image, Mail"]
    Workers -->|"5. save status and result"| DB
    Workers -->|"calls"| Ext["Gemini, Backblaze B2, Gmail"]
    Workers -.->|"6. job events"| PubSub["Redis Pub/Sub"]
    PubSub -.->|"7. live update to the owner with Socket.io"| Browser
```

1. You create a job in the dashboard.
2. The API saves it in **PostgreSQL** as `pending`, adds it to a **BullMQ** queue in **Redis**, and answers right away.
3. A **worker** takes the job, does the work, and saves the result and the status (`active`, then `completed` or `failed`).
4. Each status change goes through **Redis Pub/Sub** to **Socket.io**. The server sends it only to the owner of the job, and the browser updates live.

## Batch flows

A batch is 2 or 3 jobs that run in order. Each job type (image, AI, email) can be used once.

```mermaid
flowchart LR
    S1["Step 1<br/>Image job"] -->|"done"| S2["Step 2<br/>AI job"]
    S2 -->|"done"| S3["Step 3<br/>Email job (last step)"]
    S3 -->|"last step done"| Done(["Batch completed"])
```

Under the hood, QueueForge builds a **BullMQ FlowProducer** tree. The first step is the deepest child and the last step is the parent. BullMQ starts a parent only after its children are done, so the steps run in order.

The last step carries an `isLastStep` flag. When that step finishes, the worker marks the whole batch as completed. If any step fails all its tries, the whole batch is marked as failed.

## Design decisions

1. **Redis for speed, PostgreSQL for history.** The queue lives in Redis. Every job also has a PostgreSQL row. This lets the dashboard filter and page through old jobs, and failed jobs keep their error message.
2. **One queue per job type, each with its own limits.** AI jobs run 3 at a time and email jobs 8 at a time (both start at most 5 jobs per second). Image jobs use one worker per CPU core, minus one. A slow AI call cannot block images or emails.
3. **Images run in worker threads.** Resizing is heavy for the CPU. Separate threads keep the API fast.
4. **Idempotency keys.** Each job has a key that must be unique in the database. The same request cannot create the same job twice.
5. **Events go through Redis first, then only to the owner.** Queue events are published to a Redis channel. The server listens to it, finds the owner of the job, and sends the event to that user's Socket.io room. A browser can join only after the server checks its login cookie.

## Benchmarks

QueueForge has a built-in benchmark page (`/analytics`, after logging in) with 4 buttons — **AI**, **Email**, **Image**, **Batch**. Each one fires a small, fixed burst of real requests at the live backend and measures what comes back.

**Why so small.** The whole app — API, workers, and the benchmark runner itself — shares one free-tier server with limited memory. A larger burst was tried first and ran the server out of memory. These are deliberately small, controlled bursts, not load or stress tests, and they don't prove a particular requests-per-second ceiling — they prove the pipeline, the metrics, and the database reconciliation all work correctly under real, measured conditions.

| Benchmark | Requests sent | At once (connections) |
|---|---:|---:|
| AI | 5 | 2 |
| Email | 3 | 2 |
| Image | 3 | 1 |
| Batch | 1 | 1 |

What each number on the results screen means:

- **Requests sent / Accepted** — how many requests were made, and how many the API accepted.
- **Sample size** — how many of those accepted requests actually finished and show up in the database before the benchmark stops waiting. Can be lower than "accepted" if a job is still processing, fails, or times out.
- **Rate/sec** — accepted requests per second, during the burst.
- **p50 / p95 / p99** — how long jobs took, from accepted to completed. p50 is the typical case, p99 is close to the worst case seen. With only 1–5 samples, these describe this one run, not a statistical guarantee.
- **Reconciled / Mismatch** — whether the number of completed database rows matches the number of accepted requests.

Past results are saved, so earlier runs can be viewed again on the same page later.

The **Email** and **Batch** benchmarks each send one real email, to the project owner's own test inbox — not to a random address.

**Numbers from an actual run:**

| Benchmark | Rate/sec | p50 | p95 | p99 | Sample size |
|---|---|---|---|---|---|
| AI | 2.5 | 6.0s | 32.9s | 38.2s | 5 |
| Email | 1.0 | 2.6s | 3.0s | 3.0s | 3 |
| Image | 0.2 | 23.4s | 24.9s | 25.1s | 3 |
| Batch | 1.0 | 14.5s | 14.5s | 14.5s | 1 |

All four runs reconciled cleanly — every accepted request shows up as a completed row in the database, with none rejected, failed, or lost to a timeout.

## Tech stack

| Part | Tools |
|---|---|
| Backend | Node.js 22, TypeScript, Express 5, Zod |
| Queue | BullMQ, Redis (ioredis) |
| Database | PostgreSQL, Prisma 7 |
| Real-time | Socket.io, Redis Pub/Sub |
| Frontend | React 19, Vite, TanStack Query, Zustand, React Router, React Hook Form, CSS Modules |
| AI, email, files | Google Gemini API, Groq API (fallback), Gmail (OAuth2 with Nodemailer), Backblaze B2 (S3 API), Sharp |
| Auth and safety | JWT, Argon2, express-rate-limit with a Redis store |
| Testing and CI | Vitest, GitHub Actions |
| Run and host | Docker, Docker Compose, Nginx, Render (API and workers), Vercel (frontend) |

## Run it locally

**You need:** Node.js 22, Docker, and keys for Gemini, Backblaze B2 and Gmail (OAuth2). A Groq key is optional (it is the AI fallback). The server connects to Gmail when it starts, so the Gmail values must be real.

```bash
# 1. Get the code
git clone https://github.com/NitishPalyal/QueueForge.git
cd QueueForge

# 2. Start PostgreSQL and Redis
docker compose up -d postgres redis

# 3. Backend
cd Backend
cp .env.example .env      # open .env and fill in the values
npm install
npx prisma generate
npx prisma db push        # creates the tables
npm run dev               # API and workers on http://localhost:3000

# 4. Frontend (open a new terminal, go back to the QueueForge folder)
cd Frontend
npm install
npm run dev               # runs on http://localhost:5173
```

For the local database and Redis from step 2, use these values in `Backend/.env`:

```text
DATABASE_URL=postgresql://queueforge:queueforge@localhost:5432/queueforge
REDIS_HOST=localhost
REDIS_PORT=6379
PORT=3000
```

<details>
<summary><b>All environment variables</b></summary>

| Variable | What it is for |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | API port (use `3000`) |
| `JWT_SECRET` | Secret used to sign login tokens |
| `REDIS_HOST`, `REDIS_PORT` | Redis connection |
| `FRONTEND_URL` | Allowed frontend address for CORS and Socket.io (default `http://localhost:5173`) |
| `GEMINI_API_KEY` | Google Gemini key (first choice for AI jobs) |
| `GROQ_API_KEY` | Groq key (AI fallback) |
| `GOOGLE_USER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Gmail OAuth2, used to send emails |
| `B2_BUCKET_NAME`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_ENDPOINT` | Backblaze B2, used to store images |

When you deploy the frontend, set `VITE_API_URL` to the address of your API. You do not need it locally.

</details>

## Tests and CI

```bash
cd Backend && npm test
cd Frontend && npm test
```

GitHub Actions runs the tests and a build for the backend and the frontend on every push and pull request to `main`.

<details>
<summary><b>Project structure</b></summary>

```text
QueueForge/
├── Backend/
│   ├── prisma/schema.prisma   # Job, Batch and User tables
│   ├── server.ts              # starts the API, the workers and Socket.io
│   ├── src/
│   │   ├── auth/              # register, login, JWT, rate limits
│   │   ├── job/               # create, list, retry and delete jobs
│   │   ├── batchJob/          # batch flows (BullMQ FlowProducer)
│   │   ├── queues/            # ai, image and mail: queue, worker, service
│   │   ├── notification/      # job events through Redis Pub/Sub
│   │   ├── sockets/           # Socket.io server
│   │   ├── benchmark/         # load-test runner (autocannon)
│   │   └── config/, shared/   # env keys, Redis connection, logger
│   └── tests/                 # Vitest tests
├── Frontend/
│   └── src/features/          # auth, jobs, batches, dashboard, benchmarks
└── docker-compose.yml         # PostgreSQL, Redis, backend, worker, frontend
```

</details>

## Author

**Nitish Palyal**, backend and full-stack developer

[GitHub](https://github.com/NitishPalyal) · [LinkedIn](https://www.linkedin.com/in/TODO-YOUR-LINKEDIN) · [Email](mailto:nitishpalyal248@gmail.com)
