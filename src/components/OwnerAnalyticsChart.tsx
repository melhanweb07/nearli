import { useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CircleHelp, Eye, Heart, LoaderCircle } from 'lucide-react'

interface AnalyticsRow {
  event_date: string
  event_type: string
  event_count: number
}

interface Props {
  data: AnalyticsRow[]
  days: number
  onDaysChange: (days: number) => void
  loading: boolean
  error: boolean
  onRetry: () => void
}

export default function OwnerAnalyticsChart({ data, days, onDaysChange, loading, error, onRetry }: Props) {
  const chartData = useMemo(() => {
    const records = new Map<string, Record<string, string | number>>()
    for (const row of data) {
      const point = records.get(row.event_date) ?? { date: row.event_date, impressions: 0, views: 0, likes: 0, shares: 0 }
      if (row.event_type in point) point[row.event_type] = Number(point[row.event_type]) + Number(row.event_count)
      records.set(row.event_date, point)
    }
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const firstDay = new Date(today)
    firstDay.setDate(today.getDate() - days + 1)

    return Array.from({ length: days }, (_, index) => {
      const date = new Date(firstDay)
      date.setDate(firstDay.getDate() + index)
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      return records.get(dateKey) ?? { date: dateKey, impressions: 0, views: 0, likes: 0, shares: 0 }
    })
  }, [data, days])
  const totals = useMemo(() => chartData.reduce((sum, point) => ({
    views: Number(sum.views) + Number(point.views),
    likes: Number(sum.likes) + Number(point.likes),
  }), { views: 0, likes: 0 }), [chartData])

  return (
    <section className="analytics-panel">
      <div className="analytics-heading">
        <div><div className="eyebrow">REAL ACTIVITY, NO GUESSWORK</div><h2>Views and likes over time.</h2><p>Engagement across your promotions during this period.</p></div>
        <select value={days} onChange={(event) => onDaysChange(Number(event.target.value))}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>
      {error
        ? <div className="analytics-empty analytics-error"><CircleHelp size={17} /><span>We couldn’t load your engagement data. Check your Supabase analytics migration and try again.</span><button type="button" onClick={onRetry}>Retry</button></div>
        : loading
          ? <div className="analytics-empty"><LoaderCircle size={17} className="spin" /><span>Loading your promotion activity…</span></div>
          : <>
            <div className="analytics-summary">
              <div className="analytics-total"><span className="analytics-total-icon views"><Eye size={16} /></span><span><strong>{totals.views.toLocaleString()}</strong><small>Views</small></span></div>
              <div className="analytics-total"><span className="analytics-total-icon likes"><Heart size={16} /></span><span><strong>{totals.likes.toLocaleString()}</strong><small>Likes</small></span></div>
            </div>
            <div className="analytics-chart"><ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs><linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7768dc" stopOpacity={.24} /><stop offset="100%" stopColor="#7768dc" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="#eeedf3" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} tick={{ fontSize: 9, fill: '#9295a0' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: '#9295a0' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip labelFormatter={(value) => new Date(`${value}T00:00:00`).toLocaleDateString()} />
                <Area type="monotone" dataKey="views" name="Views" stroke="#7668d8" fill="url(#viewsGradient)" strokeWidth={2} />
                <Area type="monotone" dataKey="likes" name="Likes" stroke="#d87988" fill="transparent" strokeWidth={2} />
                <Area type="monotone" dataKey="impressions" name="Impressions" stroke="#80a38d" fill="transparent" strokeWidth={1.5} />
                <Area type="monotone" dataKey="shares" name="Shares" stroke="#d7a663" fill="transparent" strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer></div>
            {!totals.views && !totals.likes && <div className="analytics-empty"><Eye size={17} /><span>Views and likes will appear here as people discover and engage with your published promotions.</span></div>}
          </>}
    </section>
  )
}
