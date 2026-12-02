"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { assetPath } from "@/lib/asset";

export type CarouselSlide = {
  /** Path under /public (e.g. "/images/gallery/lyriq-georgetown.jpg"), or null to show a placeholder. */
  image: string | null;
  alt: string;
  caption: string;
};

const INTERVAL_MS = 5000;

export function PhotoCarousel({
  slides,
  aspect = "aspect-[4/3]",
  className = "",
}: {
  slides: CarouselSlide[];
  aspect?: string;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;

  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (paused || count < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [paused, count]);

  if (count === 0) return null;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Photos around the DC metro area"
      className={`relative overflow-hidden rounded-sm border border-white/15 bg-charcoal ${className}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        className="flex transition-transform duration-700 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${index * 100}%)` }}
      >
        {slides.map((slide, i) => (
          <figure
            key={slide.caption}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}: ${slide.caption}`}
            aria-hidden={i !== index}
            className={`relative w-full shrink-0 ${aspect}`}
          >
            {slide.image ? (
              <Image
                src={assetPath(slide.image)}
                alt={slide.alt}
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="object-cover"
                priority={i === 0}
              />
            ) : (
              <div
                role="img"
                aria-label={`Placeholder image: ${slide.alt}`}
                className="flex h-full w-full flex-col items-center justify-center gap-2 border border-dashed border-white/15 px-4 text-center"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  className="h-8 w-8 text-ivory/30"
                >
                  <rect x="3" y="5" width="18" height="14" rx="1.5" />
                  <circle cx="8.5" cy="10" r="1.5" />
                  <path d="m3 16 5-4 4 3 4-5 5 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-[11px] font-medium uppercase tracking-wide text-ivory/40">
                  Photo placeholder — {slide.alt}
                </span>
              </div>
            )}
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-5 pb-10 pt-12 text-sm font-semibold uppercase tracking-wide text-ivory">
              {slide.caption}
            </figcaption>
          </figure>
        ))}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Previous photo"
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-ivory transition hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="m12 4-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Next photo"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-ivory transition hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="m8 4 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
            {slides.map((slide, i) => (
              <button
                key={slide.caption}
                type="button"
                onClick={() => go(i)}
                aria-label={`Show photo ${i + 1}: ${slide.caption}`}
                aria-current={i === index}
                className={`h-2 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                  i === index ? "w-6 bg-gold" : "w-2 bg-ivory/50 hover:bg-ivory"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
