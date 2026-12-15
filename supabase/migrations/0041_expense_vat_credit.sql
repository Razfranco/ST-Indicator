-- זיכוי מע״מ בהוצאות. amount נשאר הסכום שנכנס לתזרים (אחרי הזיכוי); vat_amount הוא המע״מ שזוכה.
-- בטוח להרצה חוזרת.
begin;

alter table public.additional_expenses
  add column if not exists vat_amount numeric not null default 0 check (vat_amount >= 0);
alter table public.fixed_expenses
  add column if not exists vat_amount numeric not null default 0 check (vat_amount >= 0);

commit;
