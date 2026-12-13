import { KpiTile } from './page/KpiTile'

type Tone = 'positive' | 'negative' | 'neutral'

/** תאימות לאחור — אותו כרטיס מספר אחיד של כל המערכת */
export function StatTile({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: Tone }) {
  return <KpiTile label={label} value={value} tone={tone} />
}
