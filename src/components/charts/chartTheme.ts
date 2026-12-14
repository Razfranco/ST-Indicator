/**
 * מראה אחיד לכל הגרפים (DESIGN.md §5.1): רשת וצירים שקטים, צבעים רק מטוקנים,
 * כך שמצב כהה עובד בלי קוד נוסף.
 */
export const chartColor = {
  series: ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'] as const,
  neutral: 'var(--chart-5)',
  positive: 'var(--positive)',
  negative: 'var(--negative)',
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
  surface: 'var(--card)',
}

export const gridProps = { stroke: chartColor.grid, vertical: false }

export const axisTick = { fill: chartColor.axis, fontSize: 11, fontFamily: 'inherit' }

/** ציר X בעברית: הזמן זורם מימין לשמאל */
export const xAxisProps = {
  tick: axisTick,
  tickLine: false,
  axisLine: { stroke: chartColor.grid },
  reversed: true,
  tickMargin: 6,
  minTickGap: 8,
} as const

/** ציר Y בצד ימין (תחילת הקריאה) */
export const yAxisProps = {
  tick: axisTick,
  tickLine: false,
  axisLine: false,
  orientation: 'right',
  tickMargin: 4,
} as const

/** סמן הריחוף בגרף עמודות: רצועה עדינה במקום מלבן אפור כבד */
export const barCursor = { fill: 'var(--muted)', opacity: 0.6 }
