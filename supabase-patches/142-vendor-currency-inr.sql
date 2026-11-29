-- Work orders used to default vendor currency to USD. New rows follow the company,
-- which itself defaults to INR.
alter table public.manual_work_orders
  alter column vendor_currency set default 'INR';
