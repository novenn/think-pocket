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
export const LESSONS_JSON_PATH = path.join(DATA_ROOT, "lessons.json");

export function toPosixRelative(absolutePath) {
  return path.relative(WEB_ROOT, absolutePath).split(path.sep).join("/");
}

/**
 * 书目目录结构：courseware/{版本}/{年级册}/{学科}/{单元}/{课时}.html
 */
export function bookRootPath(editionKey, gradeVolumeKey, subjectKey) {
  return path.join(COURSEWARE_ROOT, editionKey, gradeVolumeKey, subjectKey);
}

export function bookIdFromParts(editionKey, gradeVolumeKey, subjectKey) {
  return `${editionKey}-${gradeVolumeKey}-${subjectKey}`;
}

export function thumbnailPathForLesson(bookId, unitFolderName, lessonFileName) {
  const lessonStem = lessonFileName.replace(/\.html$/i, "");
  return path.join(THUMBNAILS_ROOT, bookId, unitFolderName, `${lessonStem}.png`);
}
