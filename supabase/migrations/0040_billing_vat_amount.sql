-- מע״מ שנוכה מחיוב ידני. amount נשאר הסכום ללא מע״מ שנכנס לתזרים; vat_amount הוא לתצוגה בלבד.
-- בטוח להרצה חוזרת.
begin;

alter table public.customer_billings
  add column if not exists vat_amount numeric not null default 0 check (vat_amount >= 0);

-- חיובים שהוזנו עם ניכוי מע״מ לפני שהעמודה קיימת: הסכום המקורי תועד בהערה.
with parsed as (
  select id, replace(substring(billing_note from 'הוזן ([0-9][0-9,]*(?:\.[0-9]+)?) ₪ כולל מע״מ'), ',', '')::numeric as gross
  from public.customer_billings
  where vat_amount = 0 and billing_note ~ 'הוזן [0-9][0-9,]*(\.[0-9]+)? ₪ כולל מע״מ, נוכה מע״מ [0-9]+%'
)
update public.customer_billings b
set vat_amount = greatest(p.gross - b.amount, 0),
    billing_note = nullif(btrim(regexp_replace(b.billing_note,
      '\s*(·\s*)?הוזן [0-9][0-9,]*(\.[0-9]+)? ₪ כולל מע״מ, נוכה מע״מ [0-9]+%', '')), '')
from parsed p
where p.id = b.id;

commit;
