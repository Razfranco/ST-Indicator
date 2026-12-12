/**
 * משתני הסביבה של שרת העיבוד בפלטפורמה.
 * כתובת ומפתח ה-anon של Supabase נלקחים מאותם משתנים שהאתר כבר משתמש בהם (VITE_*),
 * כך שצריך להוסיף ב-Vercel רק: OPENAI_API_KEY, MENTORING_AI_WORKER_KEY, CRON_SECRET.
 */
export function serverEnv() {
  const e = process.env
  return {
    OPENAI_API_KEY: e.OPENAI_API_KEY || undefined,
    MENTORING_AI_WORKER_KEY: e.MENTORING_AI_WORKER_KEY || undefined,
    CRON_SECRET: e.CRON_SECRET && e.CRON_SECRET.length >= 32 ? e.CRON_SECRET : undefined,
    BUSINESS_SUPABASE_URL: (e.BUSINESS_SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '') || undefined,
    BUSINESS_SUPABASE_ANON_KEY: e.BUSINESS_SUPABASE_ANON_KEY || e.VITE_SUPABASE_ANON_KEY || undefined,
  }
}
