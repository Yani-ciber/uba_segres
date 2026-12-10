import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { ECharts, EChartsOption } from 'echarts';

use([BarChart, LineChart, PieChart, GridComponent, LegendComponent, TooltipComponent, SVGRenderer]);

function enlargeChartFonts(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(enlargeChartFonts);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    key === 'fontSize' && typeof item === 'number' ? Math.min(item + 2, 16) : enlargeChartFonts(item),
  ]));
}

export default function EChart({ option, height = 270, label }: { option: EChartsOption; height?: number; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const chart: ECharts = init(host.current, undefined, { renderer: 'svg' });
    chart.setOption({ textStyle: { fontSize: 14 }, ...enlargeChartFonts(option) as EChartsOption }, true);
    const resize = () => chart.resize();
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); chart.dispose(); };
  }, [option]);
  return <div ref={host} role="img" aria-label={label} style={{ width: '100%', height }} />;
}
