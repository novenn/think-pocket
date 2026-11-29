import fs from "node:fs/promises";
import path from "node:path";
import {
  compareNatural,
  editionDescription,
  editionLabel,
  gradeVolumeLabel,
  gradeVolumeSortKey,
  lessonTitle,
  subjectLabel,
  unitDisplayName,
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
  bookRootPath,
  thumbnailPathForLesson,
  toPosixRelative,
} from "./lib/paths.mjs";
import { writeLessonsJson } from "./lib/lessons.mjs";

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

async function buildBook(editionKey, gradeVolumeKey, subjectKey) {
  const bookId = bookIdFromParts(editionKey, gradeVolumeKey, subjectKey);
  const bookRootAbsolute = bookRootPath(editionKey, gradeVolumeKey, subjectKey);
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
      displayName: unitDisplayName(unitFolderName),
      lessons,
    });
  }

  return {
    id: bookId,
    subject: subjectKey,
    subjectLabel: subjectLabel(subjectKey),
    edition: editionKey,
    editionLabel: editionLabel(editionKey),
    editionDescription: editionDescription(editionKey),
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
          meta: `${book.subjectLabel} / ${book.gradeVolumeLabel} / ${unit.displayName}`,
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
  const editionKeys = await listDirectories(COURSEWARE_ROOT);

  for (const editionKey of editionKeys) {
    const gradeVolumeKeys = await listDirectories(path.join(COURSEWARE_ROOT, editionKey));
    for (const gradeVolumeKey of gradeVolumeKeys) {
      const subjectKeys = await listDirectories(path.join(COURSEWARE_ROOT, editionKey, gradeVolumeKey));
      for (const subjectKey of subjectKeys) {
        const book = await buildBook(editionKey, gradeVolumeKey, subjectKey);
        if (book.lessonCount === 0) {
          continue;
        }
        books.push(book);
      }
    }
  }

  books.sort((left, right) =>
    compareNatural(left.edition, right.edition) ||
    gradeVolumeSortKey(left.gradeVolume) - gradeVolumeSortKey(right.gradeVolume) ||
    compareNatural(left.subject, right.subject)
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
      editionDescription: book.editionDescription,
      gradeVolume: book.gradeVolume,
      gradeVolumeLabel: book.gradeVolumeLabel,
      lessonCount: book.lessonCount,
      coverThumbnail: book.coverThumbnail,
      dataFile: toPosixRelative(path.join(BOOKS_DATA_ROOT, `${book.id}.json`)),
    })),
  };

  await fs.mkdir(DATA_ROOT, { recursive: true });
  await fs.writeFile(INDEX_JSON_PATH, `${JSON.stringify(indexPayload, null, 2)}\n`, "utf8");

  const lessonsCount = await writeLessonsJson(books);

  console.log(`Wrote ${books.length} book(s) → ${path.relative(PROJECT_ROOT, INDEX_JSON_PATH)}`);
  console.log(`Wrote ${lessonsCount} lesson(s) → data/lessons.json`);
  for (const book of books) {
    console.log(`  - ${book.id} (${book.lessonCount} lessons)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
