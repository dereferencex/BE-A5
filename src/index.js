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

function cachePathFor(url) {
  const name = new URL(url).pathname.split("/").pop();
  return path.join(CACHE_DIR, `catalogue-${name}`);
}

async function loadPage(url) {
  const cachePath = cachePathFor(url);

  try {
    const html = await readFile(cachePath, "utf8");
    console.log(`CACHE HIT size=${Buffer.byteLength(html)} url=${url}`);
    return html;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const html = await fetchPage(url);
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cachePath, html);
  console.log(`FETCH size=${Buffer.byteLength(html)} status=200 url=${url}`);
  return html;
}

async function discover() {
  const urls = new Set();
  let discovered = 0;
  let pages = 0;
  let currentUrl = START_URL;

  while (currentUrl && pages < MAX_CATALOGUE_PAGES) {
    const html = await loadPage(currentUrl);
    const $ = cheerio.load(html);
    pages += 1;

    $(".product_pod h3 a").each((_, element) => {
      const href = $(element).attr("href");
      if (href) {
        urls.add(new URL(href, currentUrl).toString());
        discovered += 1;
      }
    });

    const nextHref = $("li.next a").attr("href");
    currentUrl = nextHref ? new URL(nextHref, currentUrl).toString() : null;
  }

  return { pages, discovered, urls: [...urls] };
}

try {
  const result = await discover();
  console.log(`catalogue_pages=${result.pages} discovered=${result.discovered} unique_urls=${result.urls.length}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
