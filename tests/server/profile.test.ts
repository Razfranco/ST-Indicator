import { it, expect } from "vitest";
import { validateProfileEvidence, profileEvidenceText, type ProfileResult } from "../../server/mentoring-ai/profile.js";
const a = "5f22b8b4-c35b-4fd0-864f-9d245b2ba524",
  b = "3f22b8b4-c35b-4fd0-864f-9d245b2ba524";
const sources = [
  {
    id: a,
    meeting_id: "first",
    date: "2026-10-25",
    reviewed_at: "2026-10-25",
    text: "עצרת אחרי ההפסד.",
  },
  {
    id: b,
    meeting_id: "second",
    date: "2026-11-01",
    reviewed_at: "2026-11-01",
    text: "שמרת על תקרת הסיכון.",
  },
];
const result: ProfileResult = {
  overview: "תהליך",
  observations: [
    {
      dimension: "risk_management",
      kind: "improvement",
      statement: "שיפור מדווח בשמירת סיכון",
      confidence: "medium",
      evidence: [
        { run_id: a, quote: "עצרת אחרי ההפסד." },
        { run_id: b, quote: "שמרת על תקרת הסיכון." },
      ],
    },
  ],
  open_questions: [],
};
it("accepts an observation only with matching quotes from real sources", () => {
  expect(validateProfileEvidence(result, sources)).toBe(result);
  expect(() =>
    validateProfileEvidence(result, [
      { ...sources[0], text: "טקסט אחר" },
      sources[1],
    ]),
  ).toThrow("profile_invalid");
});
it("does not treat multiple versions of a single meeting as longitudinal change", () => {
  expect(() =>
    validateProfileEvidence(result, [
      sources[0],
      { ...sources[1], meeting_id: "first" },
    ]),
  ).toThrow("profile_invalid");
});
it("allows a one-meeting baseline, but no trend claim", () => {
  const r = structuredClone(result);
  r.observations[0].kind = "baseline";
  r.observations[0].evidence = r.observations[0].evidence.slice(0, 1);
  expect(validateProfileEvidence(r, sources)).toBe(r);
  r.observations[0].kind = "pattern";
  expect(() => validateProfileEvidence(r, sources)).toThrow("profile_invalid");
});

it("excludes proposed coaching routines but retains agreed actions as profile evidence", () => {
  const text = 'תיעוד הפגישה\nעצרת אחרי ההפסד.\n\nהצעות להמשך הליווי - לבחינת המנטור\nהצעה חדשה שלא סוכמה: רישום לפני פעולה.\n\nלהמשך\nהוסכם להביא יומן לפגישה.';
  const evidence = profileEvidenceText(text);
  expect(evidence).toContain('עצרת אחרי ההפסד.');
  expect(evidence).toContain('הוסכם להביא יומן לפגישה.');
  expect(evidence).not.toContain('רישום לפני פעולה');
  const proposed = structuredClone(result);
  proposed.observations[0].kind = 'baseline';
  proposed.observations[0].evidence = [{ run_id: a, quote: 'רישום לפני פעולה' }];
  expect(() => validateProfileEvidence(proposed, [{ ...sources[0], text: evidence }])).toThrow('profile_invalid');
});
