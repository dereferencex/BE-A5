# The polite scraper — A9

JavaScript lane: Node.js 20+, built-in `fetch`, Cheerio, Zod.

## Run it

```bash
git clone https://github.com/dereferencex/BE-A5.git && cd BE-A5 && npm install && npm start
```

Outputs: `output/books.json`, `output/errors.json`, and `output/run-report.json`. The first run fetches the three catalogue pages and 60 book detail pages (about 30 seconds with the 500 ms delay); later runs read the cached HTML under `cache/`, which is gitignored.

To prove that a broken page cannot kill the run, inject one made-up URL — this uses the cached pages and makes only one request to a deliberately nonexistent page:

```bash
A9_INJECT_BAD_URL=1 npm start
```

## Target classification

- **Site:** [Books to Scrape](https://books.toscrape.com/), listed on [toscrape.com](https://toscrape.com/) as "A fictional bookstore that desperately wants to be scraped. It's a safe place for beginners learning web scraping and for developers validating their scraping technologies as well."
- **Why:** the site exists so people can practise scraping. It is a public sandbox with fictional books — no real customers, accounts, paywalls, or private data are involved.
- **Scope:** the first three catalogue pages only (`page-1.html` through `page-3.html`) and the 60 book detail pages linked from them. Nothing else on the site is fetched.
- **Data collected per book:** title, product URL, price text, availability text, rating text, description, the catalogue source page it came from, and the UTC fetch time. The price text is normalized to a numeric `price_gbp` while the original text is kept.
- **Robots check:** one request to `https://books.toscrape.com/robots.txt` returned HTTP 404 with an HTML "404 Not Found" page — **no robots file found**. A missing file is not permission, it is just a missing file. Proceeding is appropriate here because the sandbox's own published purpose is to be scraped, and the scope is deliberately small and polite.

I will not reuse this code on another site without checking its rules and terms first.

## Politeness rules

- **User-agent:** `FlyRankInternship-A9/1.0 (+https://github.com/dereferencex/BE-A5)` on every real request, so a site owner can identify the caller from their logs.
- **Timeout:** 5 seconds per request via `AbortSignal.timeout`; nothing waits forever.
- **Delay:** at least 500 ms between real requests. Cached pages never leave the machine and need no delay.
- **Cache:** HTML is saved under `cache/`; development and reruns read the saved copy instead of asking the site again.
- **Status:** only 200 is parsed. Timeouts and 5xx responses get one retry after a 1 s pause; 404 and 403 are never retried.
- **Scope:** exactly three catalogue pages, discovered through the site's own "next" link — no hardcoded book lists.

## Record schema

Defined once as a Zod schema in `src/index.js` and checked before any record is stored. `output/books.json` contains only records that pass it; failures go to `output/errors.json` with a reason.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | string | yes | non-empty |
| `product_url` | string | yes | absolute `https://` URL, also the canonical identity |
| `price_text` | string | yes | original text, e.g. `£51.77` |
| `price_gbp` | number | yes | normalized from `price_text`, finite and non-negative |
| `availability_text` | string | yes | raw availability text from the page |
| `rating_text` | string or null | yes | e.g. `Three` |
| `description` | string or null | no | `null` when the page has none |
| `source_page` | string | yes | absolute `https://` catalogue URL the book was found on |
| `fetched_at` | string | yes | ISO timestamp (provenance) |

## Evidence — a real run report

This report is from the deliberate fake-URL run: the bad page was logged and skipped, all 60 good records survived, and the run still finished with an honest count.

```json
{
  "start_time": "2026-12-17T10:28:25.818Z",
  "duration_ms": 2623,
  "pages_fetched": 0,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 1,
  "requests": 1
}
```

A normal `npm start` writes the same record counts with `failed_pages: 0`. Rerunning produces byte-identical `books.json` — no duplicates.

## Why no browser

The data is already in the HTML the server sends, so a browser would only add cost.

## Limitation

Descriptions are stored as the page presents them, including the site's truncated `...more` text, so they are not guaranteed to be complete. The selectors also depend on Books to Scrape's current markup; a redesign would require updating them.

## Ethics

If an official API exists, I use that instead of scraping. I do not bypass logins, paywalls, or blocks, and I collect only the fields this assignment needs, slowly, from a sandbox built for practice.
