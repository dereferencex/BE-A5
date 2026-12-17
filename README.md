# The polite scraper — A9

JavaScript lane: Node.js 20+, built-in `fetch`, Cheerio, Zod.

## Target classification

- **Site:** [Books to Scrape](https://books.toscrape.com/), listed on [toscrape.com](https://toscrape.com/) as "A fictional bookstore that desperately wants to be scraped. It's a safe place for beginners learning web scraping and for developers validating their scraping technologies as well."
- **Why:** the site exists so people can practise scraping. It is a public sandbox with fictional books — no real customers, accounts, paywalls, or private data are involved.
- **Scope:** the first three catalogue pages only (`page-1.html` through `page-3.html`) and the 60 book detail pages linked from them. Nothing else on the site is fetched.
- **Data collected per book:** title, product URL, price text, availability text, rating text, description, the catalogue source page it came from, and the UTC fetch time. The price text is later normalized to a numeric `price_gbp` while the original text is kept.
- **Robots check:** one request to `https://books.toscrape.com/robots.txt` returned HTTP 404 with an HTML "404 Not Found" page — **no robots file found**. A missing file is not permission, it is just a missing file. Proceeding is appropriate here because the sandbox's own published purpose is to be scraped, and the scope is deliberately small and polite.

I will not reuse this code on another site without checking its rules and terms first.
