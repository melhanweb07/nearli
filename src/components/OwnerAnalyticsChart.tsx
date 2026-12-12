import { useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Eye } from 'lucide-react'

interface AnalyticsRow {
  event_date: string
  event_type: string
  event_count: number
}

interface Props {
  data: AnalyticsRow[]
  days: number
  onDaysChange: (days: number) => void
}

export default function OwnerAnalyticsChart({ data, days, onDaysChange }: Props) {
  const chartData = useMemo(() => {
    const records = new Map<string, Record<string, string | number>>()
    for (const row of data) {
      const point = records.get(row.event_date) ?? { date: row.event_date, impressions: 0, views: 0, shares: 0 }
      if (row.event_type in point) point[row.event_type] = Number(point[row.event_type]) + Number(row.event_count)
      records.set(row.event_date, point)
    }
    return [...records.values()]
  }, [data])

  return (
    <section className="analytics-panel">
      <div className="analytics-heading">
        <div><div className="eyebrow">REAL ACTIVITY, NO GUESSWORK</div><h2>People are finding their way.</h2></div>
        <select value={days} onChange={(event) => onDaysChange(Number(event.target.value))}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>
      {chartData.length ? (
        <div className="analytics-chart"><ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <defs><linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7768dc" stopOpacity={.24} /><stop offset="100%" stopColor="#7768dc" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke="#eeedf3" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} tick={{ fontSize: 9, fill: '#9295a0' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 9, fill: '#9295a0' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip labelFormatter={(value) => new Date(`${value}T00:00:00`).toLocaleDateString()} />
            <Area type="monotone" dataKey="views" name="Views" stroke="#7668d8" fill="url(#viewsGradient)" strokeWidth={2} />
            <Area type="monotone" dataKey="impressions" name="Impressions" stroke="#80a38d" fill="transparent" strokeWidth={1.5} />
            <Area type="monotone" dataKey="shares" name="Shares" stroke="#d7a663" fill="transparent" strokeWidth={1.5} />
          </AreaChart>
        </ResponsiveContainer></div>
      ) : <div className="analytics-empty"><Eye size={17} /><span>Real post views and impressions will appear here after your promotion is live.</span></div>}
    </section>
  )
}
