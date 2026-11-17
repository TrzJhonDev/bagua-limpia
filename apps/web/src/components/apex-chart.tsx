"use client";

import type { ApexOptions } from "apexcharts";
import { useEffect, useRef } from "react";

// Dibuja un gráfico de ApexCharts. La biblioteca se carga solo en el navegador y solo cuando hay un gráfico.
// «options» debe venir memorizado (useMemo) para no redibujar en cada render.
export function ApexChart({ options, height, label }: { options: ApexOptions; height: number; label: string }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let chart: { render: () => Promise<void>; destroy: () => void } | undefined;
    let cancelled = false;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("apexcharts").then(({ default: ApexCharts }) => {
      if (cancelled || !container.current) return;
      chart = new ApexCharts(container.current, {
        ...options,
        chart: { ...options.chart, height, animations: { enabled: !calm, speed: 450 } },
      });
      void chart.render();
    });
    return () => {
      cancelled = true;
      chart?.destroy();
    };
  }, [options, height]);

  return <div ref={container} className="apex-chart" role="img" aria-label={label} style={{ minHeight: height }} />;
}
