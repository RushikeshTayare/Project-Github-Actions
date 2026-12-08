# Reelvote

A movie-night planner for suggesting films, adding attendees, voting together, and choosing a winner.

## Features

- Add movie picks with year, genre, runtime, and where to watch
- Add attendees and pass one shared screen around for voting
- Filter and sort the shortlist by genre, votes, recency, or title
- Pick from the top-voted movies, with a random tie-breaker
- Save the current round in the browser and export/import a JSON backup
- Installable offline shell with a service worker

## Run with Docker

```sh
docker build -t reelvote .
docker run --rm -p 8080:80 reelvote
``

Open http://localhost:8080.

## Deployment

GitHub Actions builds the Docker image and publishes the static app to GitHub Pages when changes are pushed to `main`.

## Demo scope

This version keeps the round in the current browser. Attendees vote one at a time on the same device. Live voting across different devices would need an authenticated backend and shared database.
