/** גרף מגמה זעיר לכרטיס KPI — SVG בלבד, בלי צירים. הכיוון בעברית: הזמן זורם מימין לשמאל */
export function Sparkline({ values, tone = 'neutral', label }: { values: number[]; tone?: 'positive' | 'negative' | 'neutral'; label: string }) {
  if (values.length < 2) return null
  const w = 96
  const h = 28
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = w / (values.length - 1)
  // RTL: הנקודה הראשונה (הישנה) בימין
  const pts = values.map((v, i) => `${(w - i * step).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`)
  const stroke = tone === 'positive' ? 'var(--color-positive)' : tone === 'negative' ? 'var(--color-negative)' : 'var(--color-chart-1)'
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <polyline points={pts.join(' ')} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="2" fill={stroke} />
    </svg>
  )
}
