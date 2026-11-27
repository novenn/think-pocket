import fs from "node:fs/promises";
import path from "node:path";
import {
  compareNatural,
  editionLabel,
  gradeVolumeLabel,
  lessonTitle,
  subjectLabel,
  unitSortKey,
  unitTitle,
} from "./lib/labels.mjs";
import {
  BOOKS_DATA_ROOT,
  COURSEWARE_ROOT,
  DATA_ROOT,
  INDEX_JSON_PATH,
  PROJECT_ROOT,
  bookIdFromParts,
  thumbnailPathForLesson,
  toPosixRelative,
} from "./lib/paths.mjs";

const FEATURED_LESSON_COUNT = 3;

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function listDirectories(directoryPath) {
  const entries = await fs.readdir(directoryPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort(compareNatural);
}

async function listLessonFiles(unitDirectoryPath) {
  const entries = await fs.readdir(unitDirectoryPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".html") && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort(compareNatural);
}

async function buildBook(subjectKey, editionKey, gradeVolumeKey) {
  const bookId = bookIdFromParts(subjectKey, editionKey, gradeVolumeKey);
  const bookRootAbsolute = path.join(COURSEWARE_ROOT, subjectKey, editionKey, gradeVolumeKey);
  const unitFolderNames = await listDirectories(bookRootAbsolute);
  unitFolderNames.sort((left, right) => unitSortKey(left) - unitSortKey(right) || compareNatural(left, right));

  const units = [];
  let lessonCount = 0;
  let coverThumbnail = null;

  for (const unitFolderName of unitFolderNames) {
    const unitAbsolute = path.join(bookRootAbsolute, unitFolderName);
    const lessonFileNames = await listLessonFiles(unitAbsolute);
    const lessons = [];

    for (const lessonFileName of lessonFileNames) {
      const lessonAbsolute = path.join(unitAbsolute, lessonFileName);
      const thumbnailAbsolute = thumbnailPathForLesson(bookId, unitFolderName, lessonFileName);
      const hasThumbnail = await pathExists(thumbnailAbsolute);
      const thumbnailRelative = hasThumbnail ? toPosixRelative(thumbnailAbsolute) : null;

      if (!coverThumbnail && thumbnailRelative) {
        coverThumbnail = thumbnailRelative;
      }

      lessons.push({
        file: lessonFileName,
        title: lessonTitle(lessonFileName),
        path: toPosixRelative(lessonAbsolute),
        thumbnail: thumbnailRelative,
      });
      lessonCount += 1;
    }

    if (lessons.length === 0) {
      continue;
    }

    units.push({
      folder: unitFolderName,
      title: unitTitle(unitFolderName),
      lessons,
    });
  }

  return {
    id: bookId,
    subject: subjectKey,
    subjectLabel: subjectLabel(subjectKey),
    edition: editionKey,
    editionLabel: editionLabel(editionKey),
    gradeVolume: gradeVolumeKey,
    gradeVolumeLabel: gradeVolumeLabel(gradeVolumeKey),
    rootPath: toPosixRelative(bookRootAbsolute),
    lessonCount,
    coverThumbnail,
    units,
  };
}

function collectFeaturedLessons(books) {
  const featured = [];
  for (const book of books) {
    for (const unit of book.units) {
      for (const lesson of unit.lessons) {
        featured.push({
          bookId: book.id,
          title: lesson.title,
          path: lesson.path,
          thumbnail: lesson.thumbnail,
          meta: `${book.subjectLabel} / ${book.editionLabel} / ${book.gradeVolumeLabel} / ${unit.folder}`,
        });
        if (featured.length >= FEATURED_LESSON_COUNT) {
          return featured;
        }
      }
    }
  }
  return featured;
}

async function main() {
  if (!(await pathExists(COURSEWARE_ROOT))) {
    throw new Error(`Courseware root not found: ${COURSEWARE_ROOT}`);
  }

  await fs.mkdir(BOOKS_DATA_ROOT, { recursive: true });

  const books = [];
  const subjectKeys = await listDirectories(COURSEWARE_ROOT);

  for (const subjectKey of subjectKeys) {
    const editionKeys = await listDirectories(path.join(COURSEWARE_ROOT, subjectKey));
    for (const editionKey of editionKeys) {
      const gradeVolumeKeys = await listDirectories(path.join(COURSEWARE_ROOT, subjectKey, editionKey));
      for (const gradeVolumeKey of gradeVolumeKeys) {
        const book = await buildBook(subjectKey, editionKey, gradeVolumeKey);
        if (book.lessonCount === 0) {
          continue;
        }
        books.push(book);
      }
    }
  }

  books.sort((left, right) =>
    compareNatural(left.subject, right.subject) ||
    compareNatural(left.edition, right.edition) ||
    compareNatural(left.gradeVolume, right.gradeVolume)
  );

  for (const book of books) {
    const bookJsonPath = path.join(BOOKS_DATA_ROOT, `${book.id}.json`);
    await fs.writeFile(bookJsonPath, `${JSON.stringify(book, null, 2)}\n`, "utf8");
  }

  const indexPayload = {
    generatedAt: new Date().toISOString(),
    featuredLessons: collectFeaturedLessons(books),
    books: books.map((book) => ({
      id: book.id,
      subject: book.subject,
      subjectLabel: book.subjectLabel,
      edition: book.edition,
      editionLabel: book.editionLabel,
      gradeVolume: book.gradeVolume,
      gradeVolumeLabel: book.gradeVolumeLabel,
      lessonCount: book.lessonCount,
      coverThumbnail: book.coverThumbnail,
      dataFile: toPosixRelative(path.join(BOOKS_DATA_ROOT, `${book.id}.json`)),
    })),
  };

  await fs.mkdir(DATA_ROOT, { recursive: true });
  await fs.writeFile(INDEX_JSON_PATH, `${JSON.stringify(indexPayload, null, 2)}\n`, "utf8");

  console.log(`Wrote ${books.length} book(s) → ${path.relative(PROJECT_ROOT, INDEX_JSON_PATH)}`);
  for (const book of books) {
    console.log(`  - ${book.id} (${book.lessonCount} lessons)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
