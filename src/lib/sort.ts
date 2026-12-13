const collator = new Intl.Collator('he', { numeric: true, sensitivity: 'base' })

/** ערך ריק (null / undefined / '') => undefined, כדי שהטבלה תשים ריקים תמיד בסוף */
export function blankToUndefined(v: string | number | null | undefined): string | number | undefined {
  return v == null || v === '' ? undefined : v
}

/** מספרים לפי ערך, טקסט לפי סדר עברי עם מספרים טבעיים ("2" לפני "10") */
export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}
