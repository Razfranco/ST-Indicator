import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useTrackCatalog } from '../../lib/useJourney'
import { trialOutcomeLabel } from '../../lib/customerJourney'
import { Field, FormActions, inputClass } from '../../components/BusinessFormControls'
import { SidePanel } from '../../components/page/SidePanel'
import { Button } from '../../components/ui/button'
import { Alert, AlertDescription } from '../../components/ui/alert'
import { toast } from '../../components/ui/toast'
import type { CustomerTrackWithTrack, TrialOutcome } from '../../types/journey.types'

const NEW = '__new'

type Draft = {
  track_id: string
  new_name: string
  new_trial: boolean
  started_on: string
  upgraded_from: string
  trial_outcome: TrialOutcome | ''
  trial_outcome_on: string
  note: string
}

function israelToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date())
}

function draftFrom(t: CustomerTrackWithTrack | null, defaultStartedOn?: string | null): Draft {
  return {
    track_id: t?.track_id ?? '',
    new_name: '',
    new_trial: false,
    started_on: t?.started_on ?? (defaultStartedOn === undefined ? israelToday() : defaultStartedOn ?? ''),
    upgraded_from: t?.upgraded_from ?? '',
    trial_outcome: t?.trial_outcome ?? '',
    trial_outcome_on: t?.trial_outcome_on ?? '',
    note: t?.note ?? '',
  }
}

/** הוספה ועריכה של מסלול שהלקוח לקח אצלנו */
export function TrackPanel({ open, personId, editing, personTracks, defaultStartedOn, onClose, onSaved }: {
  open: boolean
  personId: string
  editing: CustomerTrackWithTrack | null
  personTracks: CustomerTrackWithTrack[]
  defaultStartedOn?: string | null
  onClose: () => void
  onSaved: () => void
}) {
  const { tracks: catalog, error: catalogError, reload: reloadCatalog } = useTrackCatalog()
  const [draft, setDraft] = useState<Draft>(() => draftFrom(editing, defaultStartedOn))
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (open) setDraft(draftFrom(editing, defaultStartedOn)) }, [open, editing, defaultStartedOn])

  const isNew = draft.track_id === NEW
  const chosen = catalog.find(t => t.id === draft.track_id)
  const hasTrial = isNew ? draft.new_trial : !!chosen?.includes_indicator_trial
  const options = catalog.filter(t => t.active || t.id === editing?.track_id)
  const others = personTracks.filter(t => t.id !== editing?.id)
  const valid = (isNew ? draft.new_name.trim().length > 0 : !!draft.track_id) && !!draft.started_on

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    let trackId = draft.track_id
    if (isNew) {
      const { data, error } = await supabase.from('business_tracks')
        .insert({ name: draft.new_name.trim(), includes_indicator_trial: draft.new_trial }).select('id').single()
      if (error || !data) {
        setBusy(false)
        toast.add({ title: 'יצירת המסלול נכשלה', description: /duplicate|unique/.test(error?.message ?? '') ? 'כבר קיים מסלול בשם הזה. בחרו אותו מהרשימה.' : error?.message, type: 'error' })
        return
      }
      trackId = data.id
      void reloadCatalog()
    }
    const row = {
      track_id: trackId,
      started_on: draft.started_on,
      upgraded_from: draft.upgraded_from || null,
      trial_outcome: hasTrial && draft.trial_outcome ? draft.trial_outcome : null,
      trial_outcome_on: hasTrial && draft.trial_outcome && draft.trial_outcome !== 'in_trial' ? draft.trial_outcome_on || null : null,
      note: draft.note.trim() || null,
    }
    const { error } = editing
      ? await supabase.from('customer_tracks').update(row).eq('id', editing.id)
      : await supabase.from('customer_tracks').insert({ person_id: personId, ...row })
    setBusy(false)
    if (error) { toast.add({ title: 'שמירת המסלול נכשלה', description: error.message, type: 'error' }); return }
    toast.add({ title: editing ? 'המסלול עודכן' : 'המסלול נוסף', type: 'success' })
    onSaved()
  }

  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }))

  return (
    <SidePanel open={open} onClose={onClose} title={editing ? 'עריכת מסלול' : 'הוספת מסלול'}
      description="קורס, קורס + אינדיקטור, או כל מסלול אחר שהלקוח לקח אצלנו"
      footer={<FormActions><Button type="submit" form="track-form" disabled={busy || !valid}>שמירה</Button><Button type="button" variant="outline" onClick={onClose}>ביטול</Button></FormActions>}>
      <form id="track-form" onSubmit={save} className="flex flex-col gap-4">
        {catalogError && <Alert variant="destructive"><AlertDescription>{catalogError}</AlertDescription></Alert>}
        <Field label="מסלול" required>
          <select value={draft.track_id} required onChange={e => set({ track_id: e.target.value })} className={inputClass}>
            <option value="" disabled>בחירת מסלול</option>
            {options.map(t => <option key={t.id} value={t.id}>{t.name}{t.includes_indicator_trial ? ' (כולל ניסיון באינדיקטור)' : ''}</option>)}
            <option value={NEW}>+ מסלול חדש…</option>
          </select>
        </Field>
        {isNew && (
          <div className="flex flex-col gap-3 rounded-md border border-border p-3">
            <Field label="שם המסלול החדש" required>
              <input value={draft.new_name} maxLength={120} required onChange={e => set({ new_name: e.target.value })} className={inputClass} placeholder="למשל: קורס סווינג + אינדיקטור" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={draft.new_trial} onChange={e => set({ new_trial: e.target.checked })} />
              המסלול כולל תקופת ניסיון באינדיקטור
            </label>
          </div>
        )}
        <Field label="תאריך התחלה" required hint={!editing && defaultStartedOn ? 'התאריך הוצע לפי ActiveFlow ואפשר לערוך אותו.' : undefined}>
          <input type="date" value={draft.started_on} required onChange={e => set({ started_on: e.target.value })} className={inputClass} />
        </Field>
        {others.length > 0 && (
          <Field label="הרחבה של מסלול קודם" hint="אם הלקוח הרחיב מסלול שכבר לקח">
            <select value={draft.upgraded_from} onChange={e => set({ upgraded_from: e.target.value })} className={inputClass}>
              <option value="">לא, מסלול נפרד</option>
              {others.map(t => <option key={t.id} value={t.id}>{t.track.name} · {new Date(t.started_on + 'T12:00:00').toLocaleDateString('he-IL')}</option>)}
            </select>
          </Field>
        )}
        {hasTrial && (
          <>
            <Field label="תקופת הניסיון באינדיקטור">
              <select value={draft.trial_outcome} onChange={e => set({ trial_outcome: e.target.value as TrialOutcome | '' })} className={inputClass}>
                <option value="">טרם התחילה</option>
                {(Object.keys(trialOutcomeLabel) as TrialOutcome[]).map(k => <option key={k} value={k}>{trialOutcomeLabel[k]}</option>)}
              </select>
            </Field>
            {draft.trial_outcome && draft.trial_outcome !== 'in_trial' && (
              <Field label="תאריך ההחלטה">
                <input type="date" value={draft.trial_outcome_on} onChange={e => set({ trial_outcome_on: e.target.value })} className={inputClass} />
              </Field>
            )}
          </>
        )}
        <Field label="הערה">
          <textarea rows={3} value={draft.note} onChange={e => set({ note: e.target.value })} className={inputClass + ' h-auto py-2'} />
        </Field>
      </form>
    </SidePanel>
  )
}
