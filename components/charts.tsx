"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#7c3aed", "#ef4444", "#0891b2", "#64748b", "#db2777", "#84cc16"];
type Series = { key: string; label: string; color?: string };

export function BarCard({ data, xKey, series, height = 260, horizontal = false, money = false }: {
  data: Record<string, any>[]; xKey: string; series: Series[]; height?: number; horizontal?: boolean; money?: boolean;
}) {
  if (!data.length) return <p className="py-10 text-center text-sm text-slate-400">No data yet</p>;
  const fmt = (v: any) => (money ? "₹" + Number(v).toLocaleString("en-IN") : v);
  return (
    <div style={{ height }} role="img" aria-label="Bar chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ left: horizontal ? 24 : 0, right: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          {horizontal ? (<><XAxis type="number" tick={{ fontSize: 11 }} /><YAxis type="category" dataKey={xKey} tick={{ fontSize: 11 }} width={110} /></>)
            : (<><XAxis dataKey={xKey} tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} allowDecimals={false} /></>)}
          <Tooltip formatter={fmt as any} />
          {series.length > 1 && <Legend />}
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? COLORS[i]} radius={[3, 3, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineCard({ data, xKey, series, height = 260, money = false }: { data: Record<string, any>[]; xKey: string; series: Series[]; height?: number; money?: boolean }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-slate-400">No data yet</p>;
  return (
    <div style={{ height }} role="img" aria-label="Line chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ right: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey={xKey} tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip formatter={((v: any) => (money ? "₹" + Number(v).toLocaleString("en-IN") : v)) as any} /><Legend />
          {series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? COLORS[i]} strokeWidth={2} dot={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PieCard({ data, height = 260 }: { data: { name: string; value: number }[]; height?: number }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-slate-400">No data yet</p>;
  return (
    <div style={{ height }} role="img" aria-label="Pie chart">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
            {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
          </Pie>
          <Tooltip /><Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
