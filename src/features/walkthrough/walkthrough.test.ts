import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHAPTER_TEXTS, chapterAt, formatChapterTime, walkthroughChapters, walkthroughVideo } from "./content";

describe("passo a passo em vídeo", () => {
  it("cada capítulo do vídeo tem texto, e não sobra texto de capítulo que saiu do vídeo", () => {
    expect(walkthroughChapters.map((chapter) => chapter.id).sort()).toEqual(Object.keys(CHAPTER_TEXTS).sort());
    for (const chapter of walkthroughChapters) {
      expect(chapter.summary, chapter.id).not.toBe("");
      expect(chapter.steps.length, chapter.id).toBeGreaterThan(0);
    }
  });

  it("os capítulos vêm em ordem, dentro do vídeo, e os arquivos existem", () => {
    const starts = walkthroughChapters.map((chapter) => chapter.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(starts.at(-1)).toBeLessThan(walkthroughVideo.duration);
    for (const file of [walkthroughVideo.src, walkthroughVideo.poster, walkthroughVideo.captions]) {
      expect(existsSync(path.join(process.cwd(), "public", file)), file).toBe(true);
    }
  });

  it("tempo e capítulo atual", () => {
    expect(formatChapterTime(75.4)).toBe("1:15");
    expect(formatChapterTime(5)).toBe("0:05");
    const chapters = [{ start: 0 }, { start: 10 }, { start: 30 }];
    expect(chapterAt(chapters, 0)).toBe(0);
    expect(chapterAt(chapters, 12)).toBe(1);
    expect(chapterAt(chapters, 99)).toBe(2);
  });
});
