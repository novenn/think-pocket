import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import {
  INDEX_JSON_PATH,
  PROJECT_ROOT,
  THUMBNAILS_ROOT,
  WEB_ROOT,
  thumbnailPathForLesson,
  toPosixRelative,
} from "./lib/paths.mjs";
import { writeLessonsJson } from "./lib/lessons.mjs";

const VIEWPORT_WIDTH = 1920;
const VIEWPORT_HEIGHT = 1080;
const PAGE_SETTLE_MS = 800;
const DEFAULT_PORT = 8766;

function hasForceFlag(argv) {
  return argv.includes("--force");
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

function contentTypeFor(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  if (extension === ".png") return "image/png";
  if (extension === ".svg") return "image/svg+xml";
  if (extension === ".woff2") return "font/woff2";
  return "application/octet-stream";
}

function startStaticServer(rootDirectory, port) {
  const server = http.createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
      let relativePath = decodeURIComponent(requestUrl.pathname);
      if (relativePath.endsWith("/")) {
        relativePath = `${relativePath}index.html`;
      }
      const absolutePath = path.normalize(path.join(rootDirectory, relativePath));
      if (!absolutePath.startsWith(rootDirectory)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }
      const fileBuffer = await fs.readFile(absolutePath);
      response.writeHead(200, { "Content-Type": contentTypeFor(absolutePath) });
      response.end(fileBuffer);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

async function shouldSkipScreenshot(htmlAbsolutePath, thumbnailAbsolutePath, force) {
  if (force) {
    return false;
  }
  if (!(await pathExists(thumbnailAbsolutePath))) {
    return false;
  }
  const [htmlStat, thumbStat] = await Promise.all([
    fs.stat(htmlAbsolutePath),
    fs.stat(thumbnailAbsolutePath),
  ]);
  return thumbStat.mtimeMs >= htmlStat.mtimeMs;
}

async function main() {
  const force = hasForceFlag(process.argv.slice(2));

  if (!(await pathExists(INDEX_JSON_PATH))) {
    throw new Error("Missing data/courseware-index.json. Run `npm run catalog` first.");
  }

  const indexPayload = await readJson(INDEX_JSON_PATH);
  const server = await startStaticServer(WEB_ROOT, DEFAULT_PORT);
  const baseUrl = `http://127.0.0.1:${DEFAULT_PORT}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (launchError) {
    console.warn(`bundled chromium unavailable (${launchError.message}); trying system Chrome`);
    browser = await chromium.launch({ headless: true, channel: "chrome" });
  }
  const page = await browser.newPage({
    viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    deviceScaleFactor: 1,
  });

  let capturedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  try {
    const refreshedBooks = [];
    for (const bookSummary of indexPayload.books) {
      const bookJsonPath = path.join(WEB_ROOT, bookSummary.dataFile);
      const book = await readJson(bookJsonPath);
      refreshedBooks.push(book);

      for (const unit of book.units) {
        for (const lesson of unit.lessons) {
          const htmlAbsolute = path.join(WEB_ROOT, lesson.path);
          const thumbnailAbsolute = thumbnailPathForLesson(book.id, unit.folder, lesson.file);

          if (await shouldSkipScreenshot(htmlAbsolute, thumbnailAbsolute, force)) {
            skippedCount += 1;
            lesson.thumbnail = toPosixRelative(thumbnailAbsolute);
            continue;
          }

          await fs.mkdir(path.dirname(thumbnailAbsolute), { recursive: true });
          const lessonUrl = `${baseUrl}/${lesson.path.split("/").map(encodeURIComponent).join("/")}`;

          try {
            await page.goto(lessonUrl, { waitUntil: "networkidle", timeout: 60000 });
            await new Promise((resolve) => setTimeout(resolve, PAGE_SETTLE_MS));
            await page.screenshot({
              path: thumbnailAbsolute,
              type: "png",
              clip: {
                x: 0,
                y: 0,
                width: VIEWPORT_WIDTH,
                height: VIEWPORT_HEIGHT,
              },
            });
            lesson.thumbnail = toPosixRelative(thumbnailAbsolute);
            capturedCount += 1;
            console.log(`ok  ${lesson.path}`);
          } catch (error) {
            failedCount += 1;
            lesson.thumbnail = null;
            console.error(`fail ${lesson.path}: ${error.message}`);
          }
        }
      }

      book.coverThumbnail = book.units.flatMap((unit) => unit.lessons).find((lesson) => lesson.thumbnail)?.thumbnail ?? null;
      book.lessonCount = book.units.reduce((sum, unit) => sum + unit.lessons.length, 0);
      await fs.writeFile(bookJsonPath, `${JSON.stringify(book, null, 2)}\n`, "utf8");

      const indexBook = indexPayload.books.find((entry) => entry.id === book.id);
      if (indexBook) {
        indexBook.coverThumbnail = book.coverThumbnail;
        indexBook.lessonCount = book.lessonCount;
      }
    }

    indexPayload.generatedAt = new Date().toISOString();
    indexPayload.featuredLessons = [];
    for (const bookSummary of indexPayload.books) {
      const book = await readJson(path.join(WEB_ROOT, bookSummary.dataFile));
      for (const unit of book.units) {
        for (const lesson of unit.lessons) {
          if (indexPayload.featuredLessons.length >= 3) {
            break;
          }
          indexPayload.featuredLessons.push({
            bookId: book.id,
            title: lesson.title,
            path: lesson.path,
            thumbnail: lesson.thumbnail,
            meta: `${book.subjectLabel} / ${book.gradeVolumeLabel} / ${unit.displayName ?? unit.folder}`,
          });
        }
        if (indexPayload.featuredLessons.length >= 3) {
          break;
        }
      }
      if (indexPayload.featuredLessons.length >= 3) {
        break;
      }
    }

    await fs.writeFile(INDEX_JSON_PATH, `${JSON.stringify(indexPayload, null, 2)}\n`, "utf8");
    await writeLessonsJson(refreshedBooks);
  } finally {
    await browser.close();
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  console.log(`thumbs done: captured=${capturedCount} skipped=${skippedCount} failed=${failedCount}`);
  console.log(`thumbnails root: ${path.relative(PROJECT_ROOT, THUMBNAILS_ROOT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
