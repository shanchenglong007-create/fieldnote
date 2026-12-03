"use client";

import { useState } from "react";

import { formatDay, formatUsd } from "@/lib/format";
import type { Candle, HolderPoint } from "@/lib/types";

export function PriceChart({ candles }: { candles: Candle[] }) {
  const [index, setIndex] = useState<number | null>(null);
  if (candles.length < 2) return null;
  const points = linePoints(
    candles.map((candle) => candle.c),
    640,
    180,
  );
  const active = index == null ? null : candles[index];
  return (
    <figure className="mt-4">
      <svg
        viewBox="0 0 640 180"
        className="h-44 w-full"
        role="img"
        aria-label="Daily close from the CoinGecko OHLCV candles in this memo"
        onMouseLeave={() => setIndex(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientX - rect.left) / rect.width;
          const next = Math.round(ratio * (candles.length - 1));
          setIndex(Math.max(0, Math.min(candles.length - 1, next)));
        }}
      >
        <path d={areaPath(points, 180)} className="fill-primary/10" />
        <path d={linePath(points)} className="fill-none stroke-primary" strokeWidth="2" />
        {index != null && points[index] ? (
          <circle cx={points[index].x} cy={points[index].y} r="3.5" className="fill-primary" />
        ) : null}
      </svg>
      <figcaption className="mt-2 font-mono text-xs text-muted-foreground">
        {active
          ? `${formatDay(active.t)} close ${formatUsd(active.c)} · high ${formatUsd(active.h)} · low ${formatUsd(active.l)}`
          : "Daily closes from the candles CoinGecko returned. Move across the line to read one candle."}
      </figcaption>
    </figure>
  );
}

export function HolderChart({ points }: { points: HolderPoint[] }) {
  if (points.length < 2) return null;
  const plotted = linePoints(
    points.map((point) => point.count),
    640,
    120,
  );
  return (
    <figure className="mt-4">
      <svg viewBox="0 0 640 120" className="h-28 w-full" role="img" aria-label="Holder count history">
        <path d={linePath(plotted)} className="fill-none stroke-primary" strokeWidth="2" />
      </svg>
      <figcaption className="mt-2 font-mono text-xs text-muted-foreground">
        Holder count from {points[0]?.t.slice(0, 10)} to {points[points.length - 1]?.t.slice(0, 10)}.
      </figcaption>
    </figure>
  );
}

function linePoints(values: number[], width: number, height: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values.map((value, index) => ({
    x: values.length === 1 ? width / 2 : (index / (values.length - 1)) * width,
    y: height - ((value - min) / span) * (height - 16) - 8,
  }));
}

function linePath(points: { x: number; y: number }[]) {
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");
}

function areaPath(points: { x: number; y: number }[], height: number) {
  const last = points[points.length - 1];
  const first = points[0];
  if (!last || !first) return "";
  return `${linePath(points)} L${last.x.toFixed(2)},${height} L${first.x.toFixed(2)},${height} Z`;
}
