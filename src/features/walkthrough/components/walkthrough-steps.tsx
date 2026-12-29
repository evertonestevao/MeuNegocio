import { formatChapterTime, type WalkthroughChapter } from "../content";

/** O texto de cada capítulo, para ler sem o vídeo ou conferir um passo. Só visual. */
export function WalkthroughSteps({ chapters }: { chapters: WalkthroughChapter[] }) {
  return (
    <ol className="grid gap-4 md:grid-cols-2">
      {chapters.map((chapter, index) => (
        <li key={chapter.id} className="flex flex-col gap-2 rounded-xl border bg-card p-5">
          <p className="text-xs font-semibold text-muted-foreground uppercase">
            Passo {index + 1} · {formatChapterTime(chapter.start)}
          </p>
          <h3 className="font-medium">{chapter.title}</h3>
          <p className="text-sm text-muted-foreground">{chapter.summary}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {chapter.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
