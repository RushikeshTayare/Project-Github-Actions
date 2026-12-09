# Daymark

Daymark is a lightweight daily planner for tasks, events, and reminders. It is a static, installable web app designed to run on GitHub Pages or in an Nginx Docker container.

**Live site:** [rushikeshtayare.github.io/Project-Github-Actions](https://rushikeshtayare.github.io/Project-Github-Actions/)

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Data and reminder behavior](#data-and-reminder-behavior)
- [Run locally with Docker](#run-locally-with-docker)
- [GitHub Actions workflow](#github-actions-workflow)
- [Deployment](#deployment)
- [Repository layout](#repository-layout)
- [Security and privacy](#security-and-privacy)
- [Troubleshooting](#troubleshooting)

## Features

- Create tasks and timed events with priority, category, tags, notes, and subtasks
- Set event reminders and recurring schedules
- Complete, edit, archive, delete, and undo task changes
- Browse tasks in list or monthly calendar view
- Search, filter, and sort tasks
- Snooze reminders and mark tasks done from a reminder
- Export and import JSON backups
- Choose a color theme and dark mode
- Install the app and load its cached shell offline

## Architecture

The web app uses plain HTML, CSS, and JavaScript. GitHub Pages serves it as a static site. The Docker deployment also runs a small Node.js push server with a persistent JSON data file for subscriptions and reminder schedules.

```mermaid
flowchart LR
  User[User's browser] -->|HTTPS| Pages[GitHub Pages]
  Pages -->|Static files from app/| Web[Daymark HTML, CSS, JavaScript]
  Web --> Store[(Browser localStorage)]
  Web --> SW[Service worker]
  SW --> Cache[(Offline app shell cache)]

  BrowserPush[Web push event] -. "handler exists; no subscription backend configured" .-> SW

  RepoChange[Repository change] --> Actions[GitHub Actions]
  Actions --> Docker[Build and inspect Docker image]
  Actions --> Artifact[Upload app/ as Pages artifact]
  Artifact --> Deploy[Deploy to GitHub Pages]
```

The GitHub Actions Docker build and Pages deployment are separate jobs. The Pages deployment publishes the static files in `app/`; it does not run the Docker image. The Docker image serves the app and runs the push scheduler. The workflow builds the image for validation but does not publish it to a container registry.

## Data and reminder behavior

- Tasks, theme, and display preferences are saved in the current browser's local storage. They are not uploaded to a server and do not automatically sync to other browsers or devices.
- Use **Export backup** to save a JSON copy, then **Import backup** in another browser. Imports are size-limited and normalized before saving.
- By default, Daymark checks due reminders while its page is open and plays the locally generated alarm tone. Use **Enable alerts when Daymark is closed** to register this browser with the Docker push server; the server then schedules web push notifications while it is running.
- GitHub Pages only hosts the static app and cannot run the scheduler. For closed-page alerts, open Daymark from the public HTTPS URL of the Docker deployment, allow notifications, and enable closed-page alerts on each device.
- Web push requires internet access, an active browser push service, and device notification permission. The browser or operating system controls whether a notification makes a sound or vibrates; the app cannot force audio or override silent mode. Task titles and active reminder schedules are stored in the Docker server's persistent data volume.
- The service worker caches the app shell for offline loading. Browser support and first-time network access affect offline installation and availability.

## Run locally with Docker

Requirements: [Docker](https://docs.docker.com/get-docker/) installed and running.

From the repository root:

```sh
docker compose up --build -d
```

Open [http://localhost:8080](http://localhost:8080). To stop the app, run `docker compose down`. The named `daymark_data` volume keeps the generated push keys and reminder subscriptions across container restarts; keep this volume when updating the image.

For alerts while the app is closed, deploy this Docker app at a public HTTPS address and open Daymark from that address. In the app, allow browser notifications and choose **Enable alerts when Daymark is closed**. The server checks due reminders while it is running and sends web push notifications to subscribed devices. Your browser or operating system controls notification sound and delivery; web pages cannot force audio or override silent mode. The GitHub Pages site remains static and cannot run the scheduler.

The push server stores browser subscriptions and the title and schedule of active reminders in its data volume. Keep that volume private and persistent. The server generates and stores its VAPID keys there on first startup; losing those keys requires devices to subscribe again.

## GitHub Actions workflow

The workflow is [`.github/workflows/pipeline.yml`](.github/workflows/pipeline.yml), named **Build and deploy web app**.

### Triggers

- Push to `main`: build the Docker image and deploy to GitHub Pages.
- Pull request targeting `main`: build the Docker image; Pages deployment is skipped.
- Manual run using **Actions → Build and deploy web app → Run workflow**: build and deploy.

### Jobs

1. **Build Docker image** checks out the repo, builds `daymark-web:<commit-sha>`, and confirms the image exists.
2. **Deploy GitHub Pages** configures Pages, uploads `app/` as the artifact, and deploys it. It runs for pushes and manual runs, not pull requests.

The two jobs run independently. The workflow grants only `contents: read` by default. The Pages job additionally receives `pages: write` and `id-token: write`, which Pages deployment requires. A concurrency group prevents overlapping Pages deployments.

## Deployment

The public site is:

[https://rushikeshtayare.github.io/Project-Github-Actions/](https://rushikeshtayare.github.io/Project-Github-Actions/)

To publish a change, merge or push it to `main`. Then open the repository's **Actions** tab and confirm **Build and deploy web app** completes successfully. The deploy job publishes the contents of `app/` to the configured GitHub Pages site.

If Pages has not been enabled for the repository yet, the workflow attempts to enable and configure it. Check **Settings → Pages** and the **github-pages** environment if deployment permissions or setup need attention.

## Repository layout

```text
.
├── .github/
│   └── workflows/
│       └── pipeline.yml       # Docker build and GitHub Pages deployment
├── app/
│   ├── index.html             # App markup, styles, and browser-side logic
│   ├── manifest.webmanifest   # Installable web app metadata
│   ├── sw.js                  # Offline cache and push notification handler
│   └── icon.svg               # App icon
├── Dockerfile                 # Node container for app and push server
├── docker-compose.yml         # Persistent data volume for push schedules
├── package.json               # Push server dependency
├── server.mjs                 # Push subscription API and scheduler
├── README.md
└── index.html, manifest...,   # Root-level copies kept in sync for root hosting
    sw.js, icon.svg
```

The deployment workflow uses `app/` as the canonical published directory. Keep the root-level copies synchronized when changing app files if you use a GitHub Pages configuration that serves from the repository root.

## Security and privacy

- The app has no sign-in flow, backend, third-party analytics, or remote task storage.
- Task data stays in browser local storage unless you export and share a backup.
- Imported task values are normalized and displayed as text, not interpreted as HTML.
- GitHub Actions uses read-only repository access by default; Pages write access is limited to the deploy job.
- Do not put passwords, API keys, or other secrets in task fields or backup files.

## Troubleshooting

- **The site still shows an older version:** confirm the latest Actions run succeeded, then reload the page. If it was previously installed, close and reopen it so the updated service worker can take control.
- **No notification appears:** confirm the Docker deployment is running, open Daymark from its HTTPS URL, enable closed-page alerts on that device, allow notifications in browser settings, and check that the reminder schedule is still active.
- **Tasks are missing on another device:** data is browser-local. Import an exported JSON backup on the other device.
- **Docker cannot bind port 8080:** choose another available host port, for example `-p 8081:80`, then open `http://localhost:8081`.
- **Pages deployment fails:** inspect the failed job in the **Actions** tab and check Pages configuration and the `github-pages` environment permissions.
