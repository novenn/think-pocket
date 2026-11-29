const SUBJECT_LABELS = {
  math: "数学",
  english: "英语",
  chinese: "语文",
};

const EDITION_LABELS = {
  renjiaoban: "人教版",
};

/** 展示用描述：避免直接以「人教版」作为文案，明确是本品牌同步课件 */
const EDITION_DESCRIPTIONS = {
  renjiaoban: "人教版同步课件",
};

const GRADE_NUMBER_LABELS = {
  1: "一",
  2: "二",
  3: "三",
  4: "四",
  5: "五",
  6: "六",
};

const CHINESE_NUMBERS = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

export function subjectLabel(subjectKey) {
  return SUBJECT_LABELS[subjectKey] ?? subjectKey;
}

export function editionLabel(editionKey) {
  return EDITION_LABELS[editionKey] ?? editionKey;
}

export function editionDescription(editionKey) {
  return EDITION_DESCRIPTIONS[editionKey] ?? `${editionLabel(editionKey)}同步课件`;
}

export function gradeVolumeLabel(gradeVolumeKey) {
  const englishStyle = /^grade-(\d+)-([ABab])$/.exec(gradeVolumeKey);
  if (englishStyle) {
    const gradeText = GRADE_NUMBER_LABELS[Number(englishStyle[1])] ?? englishStyle[1];
    const volumeText = englishStyle[2].toUpperCase() === "A" ? "上" : "下";
    return `${gradeText}年级${volumeText}`;
  }
  return gradeVolumeKey;
}

/** 年级册排序：一上 → 一下 → 二上 … */
export function gradeVolumeSortKey(gradeVolumeKey) {
  const englishStyle = /^grade-(\d+)-([ABab])$/i.exec(gradeVolumeKey);
  if (englishStyle) {
    return Number(englishStyle[1]) * 10 + (englishStyle[2].toUpperCase() === "A" ? 0 : 1);
  }
  const chineseStyle = /^([一二三四五六])年级(上|下)册?$/.exec(gradeVolumeKey);
  if (chineseStyle) {
    return CHINESE_NUMBERS[chineseStyle[1]] * 10 + (chineseStyle[2] === "上" ? 0 : 1);
  }
  return Number.MAX_SAFE_INTEGER;
}

export function unitSortKey(unitFolderName) {
  const match = /^第([零一二三四五六七八九十两\d]+)单元/.exec(unitFolderName);
  if (!match) {
    return Number.MAX_SAFE_INTEGER;
  }
  const rawNumber = match[1];
  if (/^\d+$/.test(rawNumber)) {
    return Number(rawNumber);
  }
  return CHINESE_NUMBERS[rawNumber] ?? Number.MAX_SAFE_INTEGER;
}

export function unitTitle(unitFolderName) {
  const separatorIndex = unitFolderName.indexOf("-");
  if (separatorIndex === -1) {
    return unitFolderName;
  }
  return unitFolderName.slice(separatorIndex + 1);
}

/** 「第一单元-Different-friends」→「第一单元 · Different friends」 */
export function unitDisplayName(unitFolderName) {
  const separatorIndex = unitFolderName.indexOf("-");
  if (separatorIndex === -1) {
    return unitFolderName;
  }
  const unitPart = unitFolderName.slice(0, separatorIndex);
  const titlePart = unitFolderName.slice(separatorIndex + 1).replace(/-/g, " ");
  return `${unitPart} · ${titlePart}`;
}

export function lessonTitle(lessonFileName) {
  const withoutExtension = lessonFileName.replace(/\.html$/i, "");
  return withoutExtension.replace(/^\d+-/, "");
}

export function compareNatural(left, right) {
  return left.localeCompare(right, "zh-CN", { numeric: true, sensitivity: "base" });
}
