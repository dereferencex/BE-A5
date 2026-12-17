import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";

const USER_AGENT = "FlyRankInternship-A9/1.0 (+https://github.com/dereferencex/BE-A5)";
const TIMEOUT_MS = 5000;
const MIN_DELAY_MS = 500;
const MAX_CATALOGUE_PAGES = 3;
const START_URL = "https://books.toscrape.com/catalogue/page-1.html";
const CACHE_DIR = path.join(process.cwd(), "cache");

let lastRequestAt = 0;

async function waitForPoliteDelay() {
  const remaining = MIN_DELAY_MS - (Date.now() - lastRequestAt);
  if (remaining > 0) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
}

async function fetchPage(url) {
  await waitForPoliteDelay();

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  lastRequestAt = Date.now();

  if (response.status !== 200) {
    throw new Error(`FETCH FAILED status=${response.status} url=${url}`);
  }

  return await response.text();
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
  let discovered = 0;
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
        discovered += 1;
        if (!books.has(url)) books.set(url, currentUrl);
      }
    });

    const nextHref = $("li.next a").attr("href");
    currentUrl = nextHref ? new URL(nextHref, currentUrl).toString() : null;
  }

  return { pages, discovered, books };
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

async function main() {
  const { pages, discovered, books } = await discover();
  console.log(`catalogue_pages=${pages} discovered=${discovered} unique_urls=${books.size}`);

  const records = [];
  for (const [url, sourcePage] of books) {
    const html = await loadPage(url, bookCachePath(url));
    records.push(extractRecord(html, url, sourcePage));
  }

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(path.join(CACHE_DIR, "raw-records.json"), JSON.stringify(records, null, 2));

  console.log(JSON.stringify(records[0], null, 2));
  console.log(`detail_pages=${records.length}`);
  console.log(`missing_descriptions=${records.filter((record) => record.description === null).length}`);
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
