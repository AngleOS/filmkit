"use client";

import { useEffect, useRef, useState } from "react";

export type PosterVariant = {
  src: string;
  width: number;
};

// An example film's loop in its own aspect box. A responsive lazy <img> carries the poster (HTML <video poster>
// supports neither srcset/sizes nor loading="lazy", so desktop downloaded 960x540 frames for 397 px slots). The MP4
// loads only once the film scrolls into view (preload="none"), plays while on screen, and never plays for reduced
// motion; the video fades in on its first frame so there is no black flash while buffering.
export function FilmStill({
  poster,
  posterVariants,
  sizes,
  width,
  height,
  loop,
  label,
  ratio,
}: {
  poster: string;
  posterVariants?: readonly PosterVariant[];
  sizes?: string;
  width: number;
  height: number;
  loop: string;
  label: string;
  ratio: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) el.play().catch(() => {});
      else el.pause();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const srcSet = posterVariants?.map((v) => `${v.src} ${v.width}w`).join(", ");

  return (
    <div
      className="relative overflow-hidden rounded-[6px] bg-night-2"
      style={{ aspectRatio: ratio }}
    >
      {/* biome-ignore lint/performance/noImgElement: static export sets images.unoptimized and serves explicit srcset variants */}
      <img
        src={poster}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        width={width}
        height={height}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className="absolute inset-0 block h-full w-full object-cover"
      />
      <video
        ref={video}
        className={`relative block h-full w-full object-cover ${playing ? "" : "opacity-0"}`}
        src={loop}
        aria-label={label}
        muted
        loop
        playsInline
        preload="none"
        onPlaying={() => setPlaying(true)}
      />
    </div>
  );
}
