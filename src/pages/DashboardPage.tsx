import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartLegend, ChartTooltip } from '../components/charts/ChartTooltip'
import { barCursor, chartColor, gridProps, xAxisProps, yAxisProps } from '../components/charts/chartTheme'
import { useTrades } from '../lib/useTrades'
import {
  computeDashboardTotals,
  computeMonthCalendar,
  computePeriodPnl,
  computePeriodResultCounts,
  computeProfitFactor,
  computeResultCounts,
  computeTradeSuccessRate,
  currentPeriodBounds,
  filterTradesByRange,
  type DashboardScope,
  type Period,
} from '../lib/stats'
import { formatCompact, formatCurrency, formatPercent, formatProfitFactor } from '../lib/format'
import { StatTile } from '../components/StatTile'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Skeleton } from '../components/ui/skeleton'

const RESULT_SERIES = [
  { key: 'win', label: 'מרוויחות', color: chartColor.positive },
  { key: 'loss', label: 'מפסידות', color: chartColor.negative },
  { key: 'breakeven', label: 'ברייק-איבן', color: chartColor.neutral },
] as const
const RESULT_NAMES: Record<string, string> = Object.fromEntries(RESULT_SERIES.map((r) => [r.key, r.label]))

const SCOPE_LABELS: Record<DashboardScope, string> = {
  monthly: 'חודשי',
  weekly: 'שבועי',
  daily: 'יומי',
  total: 'סה״כ',
}

/** רזולוציית הפילוח בגרפים, נגזרת מהתקופה הנבחרת */
const CHART_BUCKET: Record<DashboardScope, Period> = {
  daily: 'daily',
  weekly: 'daily',
  monthly: 'weekly',
  total: 'monthly',
}

const WEEKDAY_LABELS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש']

export function DashboardPage() {
  const { trades, loading, error } = useTrades()
  const [searchParams, setSearchParams] = useSearchParams()
  const now = new Date()
  const scope = (searchParams.get('scope') as DashboardScope | null) ?? 'monthly'
  const calYear = searchParams.get('y') ? Number(searchParams.get('y')) : now.getFullYear()
  const calMonth = searchParams.get('m') != null ? Number(searchParams.get('m')) : now.getMonth()

  function updateParams(patch: Record<string, string | null>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  }

  function setScope(next: DashboardScope) {
    updateParams({ scope: next })
  }

  const scopedTrades = useMemo(() => {
    if (scope === 'monthly') {
      // בסקופ חודשי, הנתונים למעלה תמיד תואמים לחודש שמוצג ביומן (calYear/calMonth),
      // לא בהכרח לחודש הקלנדרי הנוכחי — כדי שניווט ביומן יעדכן גם את הסטטיסטיקות.
      const start = new Date(calYear, calMonth, 1)
      const end = new Date(calYear, calMonth + 1, 0, 23, 59, 59, 999)
      return filterTradesByRange(trades, start, end)
    }
    const { start, end } = currentPeriodBounds(scope)
    return filterTradesByRange(trades, start, end)
  }, [trades, scope, calYear, calMonth])

  const chartBucket = CHART_BUCKET[scope]
  const chartLimit = scope === 'total' ? 12 : 60

  const totals = useMemo(() => computeDashboardTotals(scopedTrades), [scopedTrades])
  const successRate = useMemo(() => computeTradeSuccessRate(scopedTrades), [scopedTrades])
  const resultCounts = useMemo(() => computeResultCounts(scopedTrades), [scopedTrades])
  const profitFactor = useMemo(() => computeProfitFactor(scopedTrades), [scopedTrades])
  const periodPnl = useMemo(
    () => computePeriodPnl(scopedTrades, chartBucket, chartLimit),
    [scopedTrades, chartBucket, chartLimit],
  )
  const periodResults = useMemo(
    () => computePeriodResultCounts(scopedTrades, chartBucket, chartLimit),
    [scopedTrades, chartBucket, chartLimit],
  )
  const calendar = useMemo(
    () => computeMonthCalendar(trades, calYear, calMonth),
    [trades, calYear, calMonth],
  )

  const maxAbsDayPnl = useMemo(
    () => Math.max(1, ...calendar.cells.map((c) => Math.abs(c.pnl))),
    [calendar],
  )

  function goMonth(delta: number) {
    const d = new Date(calYear, calMonth + delta, 1)
    updateParams({ y: String(d.getFullYear()), m: String(d.getMonth()) })
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-5 pb-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="text-destructive">{error}</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="flex flex-col gap-5 pb-6">
      <h2 className="font-heading text-xl font-semibold">
        דשבורד
        {scope === 'monthly' && (
          <span className="mr-2 text-sm font-normal text-muted-foreground">— {calendar.monthLabel}</span>
        )}
      </h2>

      <div className="flex gap-1 self-start rounded-lg border border-border bg-muted p-1">
        {(['monthly', 'weekly', 'daily', 'total'] as DashboardScope[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setScope(s)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
              scope === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            {SCOPE_LABELS[s]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="רווח/הפסד כולל"
          value={formatCurrency(totals.totalPnl)}
          tone={totals.totalPnl > 0 ? 'positive' : totals.totalPnl < 0 ? 'negative' : 'neutral'}
        />
        <StatTile
          label="Profit Factor"
          value={formatProfitFactor(profitFactor)}
          tone={profitFactor == null ? 'neutral' : profitFactor >= 1 ? 'positive' : 'negative'}
        />
        <StatTile label="אחוז ימים רווחיים" value={formatPercent(totals.profitableDaysPct)} />
        <StatTile
          label="אחוז רווח/הפסד"
          value={formatPercent(successRate)}
          tone={successRate == null ? 'neutral' : successRate >= 50 ? 'positive' : 'negative'}
        />
        <Card size="sm" className="gap-1 shadow-sm">
          <div className="flex flex-col gap-1 px-4">
            <span className="text-xs text-muted-foreground">מספר עסקאות (מרוויחות / מפסידות / BE)</span>
            <span className="text-lg font-semibold" dir="ltr">
              <span className="text-positive">{resultCounts.win}</span>
              <span className="text-muted-foreground/60"> / </span>
              <span className="text-negative">{resultCounts.loss}</span>
              <span className="text-muted-foreground/60"> / </span>
              <span className="text-muted-foreground">{resultCounts.breakeven}</span>
            </span>
          </div>
        </Card>
        <StatTile label="רווח ממוצע" value={formatCurrency(totals.avgWin)} tone="positive" />
        <StatTile label="הפסד ממוצע" value={formatCurrency(totals.avgLoss)} tone="negative" />
        <StatTile label="מספר עסקאות" value={String(totals.tradeCount)} />
      </div>

      <Card className="p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">יומן חודשי</h2>
          <div className="flex items-center gap-2 text-sm">
            <Button type="button" variant="outline" size="sm" onClick={() => goMonth(-1)}>
              ‹ קודם
            </Button>
            <span className="min-w-[90px] text-center font-medium text-foreground">{calendar.monthLabel}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => goMonth(1)}>
              הבא ›
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
          {WEEKDAY_LABELS.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
          {Array.from({ length: calendar.leadingBlanks }).map((_, i) => (
            <div key={`blank-${i}`} />
          ))}
          {calendar.cells.map((cell) => {
            const hasTrades = cell.tradeCount > 0
            const intensity = hasTrades ? 0.14 + 0.36 * (Math.abs(cell.pnl) / maxAbsDayPnl) : 0
            const bg = !hasTrades
              ? 'transparent'
              : cell.pnl > 0
                ? `color-mix(in oklab, var(--positive) ${Math.round(intensity * 100)}%, transparent)`
                : cell.pnl < 0
                  ? `color-mix(in oklab, var(--negative) ${Math.round(intensity * 100)}%, transparent)`
                  : 'color-mix(in oklab, var(--chart-5) 25%, transparent)'
            return (
              <div
                key={cell.dateKey}
                className="flex aspect-square flex-col items-center justify-center rounded-md border border-border/60 text-[11px]"
                style={{ backgroundColor: bg }}
                title={hasTrades ? `${cell.dateKey}: ${formatCurrency(cell.pnl)}` : cell.dateKey}
              >
                <span className="text-muted-foreground">{cell.dayOfMonth}</span>
                {hasTrades && (
                  <span
                    className="font-medium text-foreground"
                    dir="ltr"
                  >
                    {cell.pnl >= 0 ? '+' : ''}
                    {Math.round(cell.pnl)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      <Card className="gap-3 p-4">
        <h2 className="text-sm font-semibold">רווח והפסד · {SCOPE_LABELS[scope]}</h2>
        {periodPnl.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">אין עסקאות בתקופה הזו.</p>
        ) : (
          <div className="h-64" role="img" aria-label={`רווח והפסד לפי תקופה: ${periodPnl.map((p) => `${p.label} ${formatCurrency(p.pnl)}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart accessibilityLayer={false} data={periodPnl} barCategoryGap="20%" margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...xAxisProps} />
                <YAxis {...yAxisProps} width={52} tickFormatter={(v: number) => formatCompact(v, '$')} />
                <ReferenceLine y={0} stroke={chartColor.axis} strokeOpacity={0.5} />
                <Tooltip
                  cursor={barCursor}
                  content={(props) => (
                    <ChartTooltip
                      {...props}
                      names={{ pnl: 'רווח / הפסד' }}
                      format={(v) => formatCurrency(v)}
                      colorOf={(item) => (Number(item.value) >= 0 ? chartColor.positive : chartColor.negative)}
                    />
                  )}
                />
                <Bar dataKey="pnl" radius={3} maxBarSize={24}>
                  {periodPnl.map((p) => (
                    <Cell key={p.key} fill={p.pnl >= 0 ? chartColor.positive : chartColor.negative} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card className="gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">תוצאות העסקאות · {SCOPE_LABELS[scope]}</h2>
          <ChartLegend items={RESULT_SERIES.map((r) => ({ label: r.label, color: r.color }))} />
        </div>
        {periodResults.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">אין עסקאות בתקופה הזו.</p>
        ) : (
          <div className="h-64" role="img" aria-label={`תוצאות העסקאות לפי תקופה: ${periodResults.map((p) => `${p.label}: ${p.win} מרוויחות, ${p.loss} מפסידות, ${p.breakeven} ברייק-איבן`).join('; ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart accessibilityLayer={false} data={periodResults} barCategoryGap="20%" barGap={2} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...xAxisProps} />
                <YAxis {...yAxisProps} width={32} allowDecimals={false} />
                <Tooltip
                  cursor={barCursor}
                  content={(props) => <ChartTooltip {...props} names={RESULT_NAMES} format={(v) => v.toLocaleString('he-IL')} />}
                />
                {RESULT_SERIES.map((r) => (
                  <Bar key={r.key} dataKey={r.key} fill={r.color} radius={[3, 3, 0, 0]} maxBarSize={18} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  )
}
