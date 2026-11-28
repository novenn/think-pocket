import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));

export const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, "../..");
export const WEB_ROOT = path.join(PROJECT_ROOT, "web");
export const COURSEWARE_ROOT = path.join(WEB_ROOT, "database", "courseware");
export const DATA_ROOT = path.join(WEB_ROOT, "data");
export const BOOKS_DATA_ROOT = path.join(DATA_ROOT, "books");
export const THUMBNAILS_ROOT = path.join(WEB_ROOT, "database", "thumbnails");
export const INDEX_JSON_PATH = path.join(DATA_ROOT, "courseware-index.json");

export function toPosixRelative(absolutePath) {
  return path.relative(WEB_ROOT, absolutePath).split(path.sep).join("/");
}

export function bookIdFromParts(subjectKey, editionKey, gradeVolumeKey) {
  return `${subjectKey}-${editionKey}-${gradeVolumeKey}`;
}

export function thumbnailPathForLesson(bookId, unitFolderName, lessonFileName) {
  const lessonStem = lessonFileName.replace(/\.html$/i, "");
  return path.join(THUMBNAILS_ROOT, bookId, unitFolderName, `${lessonStem}.png`);
}
