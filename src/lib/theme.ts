import { useEffect, useState } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
const KEY = 'st.theme'

function systemDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

function readStored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/** ברירת מחדל: בהיר. "לפי המכשיר" ו"כהה" רק בבחירה מפורשת בתפריט המשתמש */
export function readThemePref(): ThemePref {
  const v = readStored()
  return v === 'dark' || v === 'system' ? v : 'light'
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && systemDark())
  document.documentElement.classList.toggle('dark', dark)
}

/** העדפת מראה: בהיר (ברירת מחדל) / כהה / לפי המכשיר, נשמרת במכשיר */
export function useTheme(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readThemePref)
  useEffect(() => {
    applyTheme(pref)
    if (pref !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])
  return [pref, (next) => {
    try {
      if (next === 'light') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, next)
    } catch {
      // אחסון חסום (גלישה פרטית): המראה יחול רק עד רענון
    }
    setPref(next)
  }]
}

/**
 * מסכים שעוד לא הוסבו למערכת העיצוב (פלטפורמת הביצועים, כניסה) נשארים בהירים
 * גם כשנבחר מצב כהה, ומחזירים את המראה הנבחר ביציאה מהם.
 */
export function useForceLight(): void {
  useEffect(() => {
    document.documentElement.classList.remove('dark')
    return () => applyTheme(readThemePref())
  }, [])
}
