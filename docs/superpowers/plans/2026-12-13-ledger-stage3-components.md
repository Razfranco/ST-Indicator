# Ledger — שלב 3: רכיבי בסיס — תוכנית

**Goal:** רכיבי בסיס אחידים לפי DESIGN.md, בלי לשנות לוגיקה עסקית.
**Spec:** `DESIGN.md` (אושר 2026-12-13). **Tech:** React 19, Tailwind 4, Base UI, TanStack Table v9, Heebo.

## Global Constraints
- רק טוקנים מ-index.css; אין צבעי Tailwind גולמיים ברכיבים חדשים.
- שינוי עיצובי בלבד; אין שינוי בשאילתות/סכמה/RLS/API.
- מטרות מגע 44px ב-`pointer-coarse`; טקסטים לפי DESIGN.md §8.

## Review Focus
1. טבלה עם 0 שורות / סינון שמחזיר 0 — מצב ריק נכון ולא עימוד שבור.
2. מחיקת שורות בעמוד האחרון — העימוד חוזר לעמוד קיים.
3. ייצוא CSV בעברית — נפתח נכון ב-Excel (BOM), פסיקים וגרשיים בתוכן.
4. שורה פוקוסבילית — Enter פותח, לחיצה על צ'קבוקס/⋯ לא פותחת.
5. מצב כהה — אין טקסט/רקע קשיחים שנעלמים.

## Tasks
1. **Tokens בפועל**: Heebo, Button/Badge/Input/Card/Dialog/Toast/Table לפי DESIGN.md; `StatusBadge` סמנטי; `formatDateTime`, `formatDelta` + בדיקות.
2. **DataTable** (`src/components/page/DataTable.tsx`): מיון, עימוד, כותרת דביקה, יישור מספרים, בחירה, פעולות שורה, Enter לפתיחה, ייצוא CSV (`src/lib/csv.ts` + בדיקה), כרטיסי מובייל, skeleton/ריק.
3. **KpiTile**: שינוי באחוזים עם חץ + `Sparkline` SVG.
4. **טפסים**: `Field` עם `error` + `aria-describedby`; `FormActions`.
5. **מצבים**: `ErrorState` (Alert + ניסיון נוסף), `TableSkeleton`.
6. **Layout**: תפריט צד מתכווץ (נשמר ב-localStorage), מתג מצב בהיר/כהה/מערכת בתפריט המשתמש, header לפי טוקנים.
7. אימות: tsc, build, test:unit, צילומי מסך בהיר/כהה, מחשב/טאבלט/טלפון.
