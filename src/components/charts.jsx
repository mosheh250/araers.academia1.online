import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2, BarChart3 } from 'lucide-react';

// Single-series charts use one validated categorical slot (blue); the title names the series,
// so no legend is needed. Text uses ink tokens, never the series colour.
const SERIES = '#2a78d6';
const GRID = '#e2e8f0';
const INK_MUTED = '#64748b';

function ChartTooltip({ active, payload, label, valueLabel }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow">
      <p className="font-semibold text-slate-900">{label}</p>
      <p className="text-slate-700">{valueLabel}: <span className="font-semibold tabular-nums">{payload[0].value}</span></p>
    </div>
  );
}

/** Card with a chart and a table toggle (table view for accessibility). */
export function BarChartCard({ title, data, xKey, yKey = 'count', valueLabel = 'Incidents', horizontal = false, height = 260, formatX = (v) => v, empty = 'No data yet' }) {
  const [table, setTable] = useState(false);
  const total = data.reduce((s, d) => s + (d[yKey] || 0), 0);
  const rows = data.map((d) => ({ ...d, _label: formatX(d[xKey]) }));
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-navy-900">{title}</h2>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          {table ? <><BarChart3 className="h-4 w-4" /> Chart</> : <><Table2 className="h-4 w-4" /> Table</>}
        </button>
      </div>
      {!total ? (
        <p className="py-10 text-center text-sm text-slate-500">{empty}</p>
      ) : table ? (
        <div className="table-wrap max-h-72 overflow-y-auto">
          <table className="table">
            <thead><tr><th>{title}</th><th className="text-right">{valueLabel}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r._label}><td>{r._label}</td><td className="text-right tabular-nums">{r[yKey]}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ height: horizontal ? Math.max(160, rows.length * 34 + 30) : height }}>
          <ResponsiveContainer width="100%" height="100%">
            {horizontal ? (
              <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 8 }} barCategoryGap={8}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: INK_MUTED, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="_label" width={140} tick={{ fill: '#334155', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(15,29,56,0.05)' }} content={<ChartTooltip valueLabel={valueLabel} />} />
                <Bar dataKey={yKey} fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: 'right', fill: '#334155', fontSize: 11 }} />
              </BarChart>
            ) : (
              <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="_label" tick={{ fill: INK_MUTED, fontSize: 11 }} axisLine={{ stroke: GRID }} tickLine={false} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={{ fill: INK_MUTED, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(15,29,56,0.05)' }} content={<ChartTooltip valueLabel={valueLabel} />} />
                <Bar dataKey={yKey} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
