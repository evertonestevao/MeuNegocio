"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { chapterAt, formatChapterTime, type WalkthroughChapter } from "../content";

/** Vídeo do passo a passo com a lista de capítulos: tocar num capítulo pula para ele. */
export function WalkthroughPlayer({
  video,
  chapters,
  className,
}: {
  video: { src: string; poster: string; captions: string };
  chapters: WalkthroughChapter[];
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);

  function jump(index: number) {
    const element = videoRef.current;
    if (!element) return;
    element.currentTime = chapters[index].start + 0.05;
    setCurrent(index);
    void element.play().catch(() => {});
  }

  return (
    <div className={cn("grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]", className)}>
      <video
        ref={videoRef}
        className="aspect-video w-full rounded-xl border bg-black shadow-lg"
        src={video.src}
        poster={video.poster}
        controls
        playsInline
        preload="metadata"
        onTimeUpdate={(event) => setCurrent(chapterAt(chapters, event.currentTarget.currentTime))}
      >
        <track kind="captions" src={video.captions} srcLang="pt-BR" label="Português" />
      </video>
      <ol className="flex flex-col gap-1" aria-label="Capítulos do vídeo">
        {chapters.map((chapter, index) => (
          <li key={chapter.id}>
            <button
              type="button"
              onClick={() => jump(index)}
              aria-current={index === current ? "step" : undefined}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                index === current && "bg-muted font-medium",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  index === current ? "bg-sidebar-primary text-sidebar-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {index === current ? <Play className="size-3.5" aria-hidden /> : index + 1}
              </span>
              <span className="min-w-0 flex-1">{chapter.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatChapterTime(chapter.start)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
