# העברת עיבוד ההקלטות לפלטפורמה + האצה — תוכנית

**Goal:** ה-API והעובד של mentoring-ai רצים כפונקציות Vercel בפרויקט הפלטפורמה, מהר יותר, עם דגשי סיכום.
**Spec:** docs/mentoring-processing-handoff.md (אושר), docs/superpowers/specs/2026-12-12-business-profile-erp-design.md
**Tech:** Vercel Node functions (`api/*.js`, Web-standard `GET/POST(Request)`), ESM JavaScript (רץ ישירות ב-node --test וב-Vercel בלי שלב קומפילציה), zod, pdf-lib, ffmpeg-static, @vercel/functions `waitUntil`.

## ממצאים שמשנים את התוכנית
- `enqueue` כבר מריץ שלב אחד מיד (`after`). ההמתנה היא בין תמלול לסיכום (Cron של דקה) — נפתר בשרשור.
- הגורם העיקרי לאיטיות: תמלול כל הקובץ בבקשה אחת.
- מגבלת קצב (40/שעה) באתר מבוססת על ה-DB של האתר. בפלטפורמה נשארת מגבלת 20 עיבודים ביום (ב-DB).
- Cron של דקה ייתכן שלא זמין בתוכנית של פרויקט הפלטפורמה → במקום Cron: הפלטפורמה "מעירה" את העובד (action `kick`) כשעיבוד ממתין יותר מ-45 שניות. Cron אופציונלי.

## Global Constraints
- אסור לקצר/להשמיט אודיו. כל בדיקות ההסכמה/הרשאה נשמרות.
- אין הקלטות אמיתיות בבדיקות. אין ערכי סודות בקוד.
- אתר המכירות לא משתנה בשלב זה (ניתוק רק אחרי שבוע).

## Tasks
1. **העתקה ל-`server/mentoring-ai/*.js`** (transpile מ-TS של האתר): model, openai, audio, auth, queue, profile, pdf (+fonts/rtl), http/env מקומיים. בדיקות היחידה של האתר מועברות ל-`tests/server/*.test.mjs`.
2. **`api/mentoring-ai.js`, `api/mentoring-ai-worker.js`**; `vercel.json`: rewrite שלא תופס `/api/`, `functions.maxDuration=300`, includeFiles ל-ffmpeg.
3. **האצה:** `transcribeChunked` — ffmpeg segment 600s (mono 16k mp3 32k) → תמלול מקבילי (עד 4) עם ניסיון חוזר למקטע → חיבור לפי סדר. `runPhases` — שרשור תמלול→סיכום באותה ריצה כשנשאר זמן. `kick`.
4. **מיגרציה 0033:** `meeting_ai_runs.focus_snapshot` (טריגר בעת יצירה מ-`mentorship_meetings.summary_focus`), חותמות `transcribed_at`/`summarized_at` למדידה. `summarizeTranscript` מוסיף developer message עם הדגשים.
5. **Frontend:** `src/lib/mentoringAi.ts` → `/api/mentoring-ai`; panel קורא `kick` כשממתין.
6. **אימות:** tsc, build, unit/db tests, הרצת הפונקציות מקומית מול mocks.
