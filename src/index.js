import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { z } from "zod";

const USER_AGENT = "FlyRankInternship-A9/1.0 (+https://github.com/dereferencex/BE-A5)";
const TIMEOUT_MS = 5000;
const MIN_DELAY_MS = 500;
const RETRY_DELAY_MS = 1000;
const MAX_CATALOGUE_PAGES = 3;
const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const FAKE_URL = "https://books.toscrape.com/catalogue/this-book-does-not-exist_999999/index.html";
const INJECT_BAD_URL = process.env.A9_INJECT_BAD_URL === "1";
const CACHE_DIR = path.join(process.cwd(), "cache");
const OUTPUT_DIR = path.join(process.cwd(), "output");
const RAW_RECORDS_PATH = path.join(CACHE_DIR, "raw-records.json");
const BOOKS_PATH = path.join(OUTPUT_DIR, "books.json");
const ERRORS_PATH = path.join(OUTPUT_DIR, "errors.json");
const REPORT_PATH = path.join(OUTPUT_DIR, "run-report.json");

const httpsUrl = z.string().refine((value) => value.startsWith("https://"), "must start with https://");

const recordSchema = z.object({
  title: z.string().min(1),
  product_url: httpsUrl,
  price_text: z.string().min(1),
  price_gbp: z.number().finite().nonnegative(),
  availability_text: z.string(),
  rating_text: z.string().nullable(),
  description: z.string().nullable().optional(),
  source_page: httpsUrl,
  fetched_at: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "must be an ISO date"),
});

const stats = {
  requests: 0,
  pagesFetched: 0,
  cacheHits: 0,
  failedPages: 0,
  validRecords: 0,
  invalidRecords: 0,
};

let lastRequestAt = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPoliteDelay() {
  const remaining = MIN_DELAY_MS - (Date.now() - lastRequestAt);
  if (remaining > 0) await delay(remaining);
}

async function fetchPage(url) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await waitForPoliteDelay();
    stats.requests += 1;

    try {
      const response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      lastRequestAt = Date.now();

      if (response.status >= 500) {
        if (attempt === 1) {
          console.error(`RETRY status=${response.status} attempt=2 url=${url}`);
          await delay(RETRY_DELAY_MS);
          continue;
        }
        throw new Error(`FETCH FAILED status=${response.status} url=${url}`);
      }

      if (response.status !== 200) {
        throw new Error(`FETCH FAILED status=${response.status} url=${url}`);
      }

      stats.pagesFetched += 1;
      return await response.text();
    } catch (error) {
      lastRequestAt = Date.now();
      if (attempt === 1 && error.name === "TimeoutError") {
        console.error(`RETRY timeout attempt=2 url=${url}`);
        await delay(RETRY_DELAY_MS);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`FETCH FAILED url=${url}`);
}

function catalogueCachePath(url) {
  const name = new URL(url).pathname.split("/").pop();
  return path.join(CACHE_DIR, `catalogue-${name}`);
}

function bookCachePath(url) {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  const slug = parts[parts.length - 2] ?? parts[parts.length - 1];
  return path.join(CACHE_DIR, "details", `${slug}.html`);
}

async function loadPage(url, cachePath) {
  try {
    const html = await readFile(cachePath, "utf8");
    stats.cacheHits += 1;
    console.log(`CACHE HIT size=${Buffer.byteLength(html)} url=${url}`);
    return html;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const html = await fetchPage(url);
  await mkdir(path.dirname(cachePath), { recursive: true });
  await writeFile(cachePath, html);
  console.log(`FETCH size=${Buffer.byteLength(html)} status=200 url=${url}`);
  return html;
}

async function discover() {
  const books = new Map();
  let pages = 0;
  let currentUrl = START_URL;

  while (currentUrl && pages < MAX_CATALOGUE_PAGES) {
    const html = await loadPage(currentUrl, catalogueCachePath(currentUrl));
    const $ = cheerio.load(html);
    pages += 1;

    $(".product_pod h3 a").each((_, element) => {
      const href = $(element).attr("href");
      if (href) {
        const url = new URL(href, currentUrl).toString();
        if (!books.has(url)) books.set(url, currentUrl);
      }
    });

    const nextHref = $("li.next a").attr("href");
    currentUrl = nextHref ? new URL(nextHref, currentUrl).toString() : null;
  }

  return books;
}

function extractRecord(html, url, sourcePage) {
  const $ = cheerio.load(html);
  const product = $(".product_main");
  const ratingClasses = (product.find(".star-rating").attr("class") ?? "").split(" ").filter(Boolean);
  const description = $("#product_description + p").first().text().replace(/\s+/g, " ").trim() || null;

  return {
    title: product.find("h1").text().trim(),
    product_url: url,
    price_text: product.find(".price_color").text().trim(),
    availability_text: product.find(".instock.availability").text().replace(/\s+/g, " ").trim(),
    rating_text: ratingClasses.find((name) => name !== "star-rating") ?? null,
    description,
    source_page: sourcePage,
    fetched_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
}

async function loadRawRecords() {
  if (!INJECT_BAD_URL) {
    try {
      const records = JSON.parse(await readFile(RAW_RECORDS_PATH, "utf8"));
      console.log(`RAW CACHE HIT records=${records.length}`);
      return records;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  const books = await discover();
  if (INJECT_BAD_URL) books.set(FAKE_URL, START_URL);

  const records = [];
  for (const [url, sourcePage] of books) {
    try {
      const html = await loadPage(url, bookCachePath(url));
      records.push(extractRecord(html, url, sourcePage));
    } catch (error) {
      stats.failedPages += 1;
      console.error(`PAGE FAILED url=${url} reason=${error.message}`);
    }
  }

  if (!INJECT_BAD_URL) {
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(RAW_RECORDS_PATH, JSON.stringify(records, null, 2));
  }
  console.log(`RAW BUILT records=${records.length}`);
  return records;
}

function normalize(raw) {
  const match = (raw.price_text ?? "").match(/[0-9]+(?:\.[0-9]{1,2})?/);
  return { ...raw, price_gbp: match ? Number(match[0]) : Number.NaN };
}

async function main() {
  const rawRecords = await loadRawRecords();

  const unique = new Map();
  for (const raw of rawRecords) {
    if (!unique.has(raw.product_url)) unique.set(raw.product_url, normalize(raw));
  }

  const valid = [];
  const errors = [];
  for (const record of unique.values()) {
    const result = recordSchema.safeParse(record);
    if (result.success) {
      valid.push(result.data);
    } else {
      errors.push({
        product_url: record.product_url,
        reason: result.error.issues.map((issue) => `${issue.path.join(".") || "record"}: ${issue.message}`).join("; "),
      });
    }
  }
  stats.validRecords = valid.length;
  stats.invalidRecords = errors.length;

  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(BOOKS_PATH, JSON.stringify(valid, null, 2));
  await writeFile(ERRORS_PATH, JSON.stringify(errors, null, 2));

  console.log(`valid=${valid.length} invalid=${errors.length} duplicates=${rawRecords.length - unique.size}`);
}

const startTime = new Date().toISOString();
const startedAt = Date.now();

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(REPORT_PATH, JSON.stringify({
    start_time: startTime,
    duration_ms: Date.now() - startedAt,
    pages_fetched: stats.pagesFetched,
    cache_hits: stats.cacheHits,
    valid_records: stats.validRecords,
    invalid_records: stats.invalidRecords,
    failed_pages: stats.failedPages,
    requests: stats.requests,
  }, null, 2));
}
