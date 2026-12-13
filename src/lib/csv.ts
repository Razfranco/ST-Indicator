export type CsvCell = string | number | null | undefined

/** תא שמתחיל בתו נוסחה נפתח ב-Excel כנוסחה — מנטרלים עם גרש (מספרים שליליים נשארים) */
function neutralise(value: string): string {
  if (/^[=+@\t\r]/.test(value)) return "'" + value
  if (value.startsWith('-') && !/^-\d+(\.\d+)?$/.test(value)) return "'" + value
  return value
}

function escapeCell(cell: CsvCell): string {
  if (cell == null) return ''
  const text = typeof cell === 'number' ? String(cell) : neutralise(cell)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** CSV עם BOM כדי ש-Excel יציג עברית נכון */
export function toCsv(headers: string[], rows: CsvCell[][]): string {
  return '﻿' + [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n')
}

export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Safari מבטל הורדה אם הכתובת משוחררת מיד
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
