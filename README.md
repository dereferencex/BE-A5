# The polite scraper — A9

JavaScript lane: Node.js 20+, built-in `fetch`, Cheerio, Zod.

## Target classification

- **Site:** [Books to Scrape](https://books.toscrape.com/), listed on [toscrape.com](https://toscrape.com/) as "A fictional bookstore that desperately wants to be scraped. It's a safe place for beginners learning web scraping and for developers validating their scraping technologies as well."
- **Why:** the site exists so people can practise scraping. It is a public sandbox with fictional books — no real customers, accounts, paywalls, or private data are involved.
- **Scope:** the first three catalogue pages only (`page-1.html` through `page-3.html`) and the 60 book detail pages linked from them. Nothing else on the site is fetched.
- **Data collected per book:** title, product URL, price text, availability text, rating text, description, the catalogue source page it came from, and the UTC fetch time. The price text is later normalized to a numeric `price_gbp` while the original text is kept.
- **Robots check:** one request to `https://books.toscrape.com/robots.txt` returned HTTP 404 with an HTML "404 Not Found" page — **no robots file found**. A missing file is not permission, it is just a missing file. Proceeding is appropriate here because the sandbox's own published purpose is to be scraped, and the scope is deliberately small and polite.

I will not reuse this code on another site without checking its rules and terms first.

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
