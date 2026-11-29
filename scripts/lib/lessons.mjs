import fs from "node:fs/promises";
import { DATA_ROOT, LESSONS_JSON_PATH } from "./paths.mjs";

/**
 * 把书目结构摊平成「全部课件」清单，供课件列表页做搜索与滚动加载。
 */
export function lessonEntriesFromBooks(books) {
  const entries = [];
  for (const book of books) {
    const editionText = book.editionDescription ?? book.editionLabel;
    for (const unit of book.units) {
      const unitName = unit.displayName ?? unit.folder;
      for (const lesson of unit.lessons) {
        entries.push({
          bookId: book.id,
          title: lesson.title,
          path: lesson.path,
          thumbnail: lesson.thumbnail,
          unitFolder: unit.folder,
          unitName,
          subjectLabel: book.subjectLabel,
          gradeVolumeLabel: book.gradeVolumeLabel,
          editionLabel: book.editionLabel,
          editionText,
        });
      }
    }
  }
  return entries;
}

export async function writeLessonsJson(books) {
  const lessons = lessonEntriesFromBooks(books);
  const payload = {
    generatedAt: new Date().toISOString(),
    count: lessons.length,
    lessons,
  };
  await fs.mkdir(DATA_ROOT, { recursive: true });
  await fs.writeFile(LESSONS_JSON_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return lessons.length;
}
