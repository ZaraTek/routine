-- On hold: pause a recurring task without earning strikes. Run once in the Supabase SQL Editor.

alter table tasks add column if not exists paused_from date;  -- set while on hold
alter table tasks add column if not exists hold_periods jsonb not null default '[]';  -- finished holds: [{"from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}]
