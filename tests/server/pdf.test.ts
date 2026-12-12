import { it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { writeFileSync } from "node:fs";
import { generateMentoringPdf } from "../../server/mentoring-ai/pdf.js";
import { plainSummary, type MeetingSummary } from "../../server/mentoring-ai/model.js";
export const sampleSummary: MeetingSummary = {
  title: "סיכום מפגש ליווי",
  summary:
    "השבוע תיארת החלטה להמתין להזדמנות שתואמת את התוכנית. שיתפת שלא הגדלת סיכון לאחר הפסד וששמרת על היומן. אני מבסוט מהבחירה להגן על התהליך גם כשהשוק לא נתן פידבק מיידי. מדובר בדיווח מהמפגש ולא בנתונים שאומתו מול חשבון המסחר.",
  snapshot: [
    { label: "יחידת סיכון מדווחת", value: "100-150$" },
    { label: "ימי מסחר שדווחו", value: "2" },
    { label: "הרגל לעבודה", value: "תיעוד עקבי" },
    { label: "החלטה", value: "שמירה על התוכנית" },
  ],
  sections: Array.from({ length: 5 }, (_, i) => ({
    heading: [
      "ההחלטה להמתין",
      "הסיכון והמרחב לטעות",
      "היומן והפידבק",
      "איך בודקים עקביות",
      "השאלות שהעלית",
    ][i],
    paragraphs: Array.from(
      { length: 2 },
      () =>
        "סיפרת שבחרת לבדוק את התנאים לפני הכניסה ולשמור על הגבולות שהגדרת. אני מחזק את ההחלטה משום שהיא מאפשרת לבחון את ההתנהלות לאורך זמן, בלי לייחס משמעות מוגזמת לעסקה בודדת. כשאין מספיק נתונים, חשוב להגיד את זה ולהמשיך לתעד במקום להשלים את החסר בניחוש.",
    ),
  })),
  insights: [
    "התקדמות נבחנת לפי ההתנהלות שתיארת, ולא לפי רווח בודד.",
    "היומן מאפשר לחזור להחלטות ולבדוק אותן עם ההקשר.",
  ],
  decisions: ["להמשיך לפי תקרת הסיכון שנקבעה במפגש, בלי להגדיל אותה בדיעבד."],
  closing:
    "כל הכבוד על הבחירה לשמור על התהליך ועל השיתוף. נמשיך לבדוק אותו יחד.",
  action_items: [
    { task: "להביא לפגישה הבאה שתי דוגמאות מהיומן.", owner: "", due: "" },
  ],
  questions: [],
  review_notes: ["INTERNAL_NOTE_MUST_NOT_BE_EXPORTED"],
  sufficient_source: true,
};
it("creates a white, branded Hebrew multipage document from the reviewed text only", async () => {
  const bytes = await generateMentoringPdf({
    name: "תלמיד בדיקה",
    date: "04.11.2026",
    duration: 60,
    body: plainSummary(sampleSummary),
    summary: sampleSummary,
  });
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBeGreaterThan(1);
  expect(doc.getPageCount()).toBeLessThan(7);
  for (const p of doc.getPages())
    expect(
      p.node
        .Resources()
        ?.lookupMaybe(
          (await import("pdf-lib")).PDFName.of("XObject"),
          (await import("pdf-lib")).PDFDict,
        ),
    ).toBeDefined();
  expect(plainSummary(sampleSummary)).not.toContain("INTERNAL_NOTE");
  if (process.env.WRITE_MENTORING_PDF === "1")
    writeFileSync("/tmp/sharktrade-mentoring-preview.pdf", bytes);
});
