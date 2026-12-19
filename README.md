# THC — The Human Collective

> Reclaiming humanity

![THC Logo](assets/images/thc-logo.png)

This repository powers the Jekyll-based GitHub Pages website for **The Human Collective (THC)** at `https://samratkar.github.io/thc/`.

## Publishing Webpages Directly Into This Repo

You can publish new pages and posts in three simple ways:

### 1. Drop a Markdown file anywhere (zero boilerplate)
Create any `.md` file (for example `manifesto.md` or `notes/session-1.md`) starting with a `# Heading`:

```markdown
# My New Page

Write your content in Markdown here.
```

Because `jekyll-optional-front-matter`, `jekyll-default-layout`, and `jekyll-titles-from-headings` are enabled in `_config.yml`, Jekyll automatically gives it the THC `page` layout, extracts the title from `# My New Page`, and adds it to the homepage **Published Pages** directory and `/writings/`.

If you want a page to also appear in the top navigation bar, add small front matter:

```yaml
---
title: Manifesto
permalink: /manifesto/
nav: true
nav_order: 5
---
```

### 2. Publish a standalone HTML webpage
Drop any `.html` file anywhere in the repository:
- **With front matter (`---`)**: it renders inside the THC header, theme, and footer.
- **Without front matter**: GitHub Pages serves your raw HTML file directly as-is at its path (great for custom interactive pages).

### 3. Publish a Gathering or Writing post
Add a Markdown file in `_posts/` named `YYYY-MM-DD-your-title.md` (with `categories: [gatherings]` for meetups or `categories: [writings]` for essays).

## Enabling GitHub Pages

1. Push the `main` branch to `https://github.com/samratkar/thc`.
2. In GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.

## Local Preview

```powershell
bundle install
bundle exec jekyll serve
```

Then open `http://localhost:4000/thc/`.

## Updating the Value Database

Per-pillar CSV source files live in `assets/db/csv/` (`love.csv`, `compassion.csv`, `integrity.csv`, `justice.csv`, `respect.csv`, `responsibility.csv`, `wisdom.csv`, `courage.csv`). Whenever you place updated CSVs into `assets/db/csv/`, run:

```powershell
python scripts/build_value_db.py
```

This rebuilds:
- `assets/db/values.db` (SQLite 3 with a `pillars` table, separate tables per pillar, and an `all_entries` view — queried directly in the browser via `/values/`)
- `assets/db/values.json` and `assets/db/pillars/<slug>.json`
- `assets/db/values.csv` and `assets/db/schema.json`
