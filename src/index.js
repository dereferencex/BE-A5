import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const USER_AGENT = "FlyRankInternship-A9/1.0 (+https://github.com/dereferencex/BE-A5)";
const TIMEOUT_MS = 5000;
const PAGE_URL = "https://books.toscrape.com/catalogue/page-1.html";
const CACHE_PATH = path.join(process.cwd(), "cache", "catalogue-page-1.html");

async function fetchPage(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status !== 200) {
    throw new Error(`FETCH FAILED status=${response.status} url=${url}`);
  }

  return await response.text();
}

async function loadPage(url, cachePath) {
  try {
    const html = await readFile(cachePath, "utf8");
    console.log(`CACHE HIT size=${Buffer.byteLength(html)} path=${cachePath}`);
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

try {
  await loadPage(PAGE_URL, CACHE_PATH);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
