# Daymark

A lightweight daily planner for tasks, events, calendars, and reminders.

## Features

- Create tasks and timed events with priorities, categories, tags, notes, and subtasks
- Calendar view, recurring events, snooze, and browser notifications
- Search, filter, archive, undo, and export/import JSON backups
- Installable offline shell for GitHub Pages

## Reminders and data

Daymark stores tasks in the current browser. Reminders are checked while the app page is open; notification permission lets the browser show an alert. The app cannot reliably send alarms after the browser is closed because GitHub Pages is static and has no scheduled server or push subscription backend. Export a backup to move tasks to another browser or device.

## Run with Docker

```sh
docker build -t daymark-web .
docker run --rm -p 8080:80 daymark-web
```

Open http://localhost:8080.

## Deployment

GitHub Actions builds the Docker image and publishes the `app/` folder to GitHub Pages on pushes to `main`.
