-- =====================================================================
--  BỔ SUNG: BÁO CÁO GIAO BAN ĐỊNH KỲ (cá nhân & Tổ) – chạy 1 lần trong SQL Editor
--  An toàn khi chạy lại nhiều lần; không thay đổi dữ liệu hiện có
-- =====================================================================
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('ca_nhan','to')),
  pkey text not null,
  staff_id uuid references staff(id) on delete cascade,
  unit_id uuid references units(id) on delete cascade,
  scope_key text not null unique,
  status text not null default 'nhap' check (status in ('nhap','da_gui')),
  data jsonb not null default '{}'::jsonb,
  updated_by uuid references staff(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Được lập báo cáo của Tổ: lãnh đạo quản lý đơn vị, Phó TP, hoặc Tổ trưởng của đơn vị
create or replace function app_team_report(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select app_manages(u) or app_role() = 'pho_truong_phong' or (app_role() = 'to_truong' and app_unit() = u) $$;

-- Báo cáo cá nhân luôn gắn với đơn vị của cán bộ; ghi người cập nhật
create or replace function guard_report() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'ca_nhan' then
    select unit_id into new.unit_id from staff where id = new.staff_id;
    new.scope_key := 'cn|' || new.pkey || '|' || new.staff_id;
  else
    new.scope_key := 'to|' || new.pkey || '|' || new.unit_id;
  end if;
  new.updated_by := app_me(); new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_guard_report on reports;
create trigger trg_guard_report before insert or update on reports for each row execute function guard_report();

alter table reports enable row level security;
drop policy if exists rep_r on reports;
create policy rep_r on reports for select using (staff_id = app_me() or app_sees_unit(unit_id));
drop policy if exists rep_w on reports;
create policy rep_w on reports for all
  using (case when kind = 'to' then app_team_report(unit_id) else (staff_id = app_me() or app_manages(unit_id)) end)
  with check (case when kind = 'to' then app_team_report(unit_id) else (staff_id = app_me() or app_manages(unit_id)) end);

grant select, insert, update, delete on reports to authenticated;
grant execute on function app_team_report(uuid) to anon, authenticated;
