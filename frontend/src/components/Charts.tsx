"use client";

import { money } from "@/lib/format";

export interface BarDatum {
  label: string;
  value: number;
  /** Texto del tooltip y de la lectura accesible. */
  title?: string;
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));

/** Gráfico de barras verticales. Con muchas barras se desplaza horizontalmente en pantallas chicas. */
export function BarChart({ data, format = money, height = 200 }: { data: BarDatum[]; format?: (n: number) => string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const barArea = height - 20;
  const colWidth = data.length > 20 ? 26 : 44;
  const total = data.reduce((s, d) => s + d.value, 0);

  if (data.length === 0 || total === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">Sin datos en este período.</p>;
  }

  return (
    <div>
      <div className="mb-1 text-right text-xs text-slate-500">Máximo: {format(max)}</div>
      <div className="overflow-x-auto pb-1">
        <div style={{ minWidth: data.length * colWidth }}>
          <div className="flex items-end gap-1 border-b border-slate-200" style={{ height }}>
            {data.map((d, i) => (
              <div key={`${i}-${d.label}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={d.title ?? `${d.label}: ${format(d.value)}`}>
                <span className="mb-0.5 h-4 text-[10px] leading-4 text-slate-600">{d.value > 0 ? compact(d.value) : ""}</span>
                <div
                  className="w-full max-w-10 rounded-t bg-blue-600"
                  style={{ height: d.value > 0 ? Math.max(3, Math.round((d.value / max) * barArea)) : 0 }}
                  role="img"
                  aria-label={d.title ?? `${d.label}: ${format(d.value)}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-1">
            {data.map((d, i) => (
              <div key={`${i}-${d.label}`} className="min-w-0 flex-1 truncate text-center text-[11px] text-slate-600">
                {d.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface RankItem {
  label: string;
  sub?: string;
  value: number;
  valueLabel: string;
}

/** Ranking en barras horizontales (la más larga es la primera). */
export function RankChart({ items, empty = "Sin datos en este período." }: { items: RankItem[]; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ol className="space-y-2.5">
      {items.map((it, idx) => (
        <li key={`${idx}-${it.label}`}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">
              <span className="mr-1.5 text-xs font-bold text-blue-700">{idx + 1}.</span>
              <span className="font-medium text-slate-800">{it.label}</span>
            </span>
            <span className="shrink-0 font-semibold text-slate-800">{it.valueLabel}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-blue-100">
            <div className="h-2 rounded-full bg-blue-600" style={{ width: `${(it.value / max) * 100}%` }} />
          </div>
          {it.sub && <div className="mt-0.5 text-xs text-slate-500">{it.sub}</div>}
        </li>
      ))}
    </ol>
  );
}

export interface PieDatum {
  label: string;
  value: number;
  color: string;
}

/** Gráfico circular (dona) con leyenda: cantidad y porcentaje de cada parte. */
export function PieChart({ data, unit = "" }: { data: PieDatum[]; unit?: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return <p className="py-8 text-center text-sm text-slate-500">Sin datos en este período.</p>;
  const r = 15.9155; // circunferencia = 100
  // Inicio de cada parte (empieza arriba y avanza en sentido horario)
  const starts = data.map((_, i) => 25 - data.slice(0, i).reduce((s, d) => s + (d.value / total) * 100, 0));
  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <svg viewBox="0 0 42 42" className="h-36 w-36" role="img" aria-label={data.map((d) => `${d.label}: ${d.value}`).join(", ")}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="#e2e8f0" strokeWidth="7" />
        {data.map((d, i) => {
          const pct = (d.value / total) * 100;
          return (
            <circle key={d.label} cx="21" cy="21" r={r} fill="none" stroke={d.color} strokeWidth="7" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={starts[i]}>
              <title>{`${d.label}: ${d.value}`}</title>
            </circle>
          );
        })}
        <text x="21" y="23" textAnchor="middle" className="fill-blue-900 text-[6px] font-bold">
          {total}
        </text>
      </svg>
      <ul className="space-y-1 text-sm">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: d.color }} />
            <span>
              {d.label}: <strong>{d.value}</strong> {unit} ({Math.round((d.value / total) * 100)}%)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}