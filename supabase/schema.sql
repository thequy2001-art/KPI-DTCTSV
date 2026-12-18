-- =====================================================================
--  HỆ THỐNG QUẢN LÝ VÀ PHÂN CÔNG NHIỆM VỤ – TỔ CÔNG TÁC SINH VIÊN, PHÒNG ĐÀO TẠO VÀ CÔNG TÁC SINH VIÊN
--  Chạy toàn bộ file này trong Supabase > SQL Editor (1 lần), sau đó chạy seed.sql
--  Phân quyền được kiểm soát tại máy chủ bằng Row Level Security (RLS).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------- BẢNG ----------
create table if not exists units (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  leader_id uuid            -- Phó TP (hoặc TP) phụ trách đơn vị
);

create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users(id) on delete set null,
  email text unique,
  full_name text not null,
  title text,
  role text not null default 'can_bo'
    check (role in ('truong_phong','pho_truong_phong','to_truong','can_bo','cho_kich_hoat')),
  unit_id uuid references units(id),
  active boolean not null default true,
  created_at timestamptz default now()
);
alter table units drop constraint if exists units_leader_fk;
alter table units add constraint units_leader_fk foreign key (leader_id) references staff(id) on delete set null;

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  year int not null,
  code text,
  unit_id uuid not null references units(id),
  owner_id uuid references staff(id),
  title text not null,
  description text,
  schedule text, duration text, output text, prerequisites text, collaborators text,
  deadline_text text,
  kpi_weight numeric not null default 0,
  qd_codes text[] not null default '{}',
  months int[] not null default '{}',
  due_day int not null default 28 check (due_day between 1 and 31),
  level int not null default 2 check (level between 1 and 3),
  kind text not null default 'dinh_ky' check (kind in ('dinh_ky','dot_xuat','giao_viec','ke_khai')),
  approval text not null default 'cho_duyet' check (approval in ('cho_duyet','da_duyet','tu_choi','huy')),
  approval_note text,
  linh_vuc text check (linh_vuc in ('ctsv','ts','chung')),
  start_date date, due_date date,
  created_by uuid references staff(id),
  approved_by uuid references staff(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table tasks add column if not exists linh_vuc text;
create index if not exists tasks_unit_year on tasks(unit_id, year);
create index if not exists tasks_owner on tasks(owner_id);

create table if not exists progress (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  year int not null,
  month int not null check (month between 1 and 12),
  status text not null default 'chua' check (status in ('chua','dang','xong')),
  percent int not null default 0 check (percent between 0 and 100),
  done_date date,
  evidence_url text,
  note text,
  leader_score int check (leader_score between 0 and 100),
  leader_note text,
  updated_by uuid references staff(id),
  updated_at timestamptz default now(),
  unique (task_id, year, month)
);

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks(id) on delete cascade,
  from_id uuid references staff(id),
  to_id uuid references staff(id),
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists qd_duties (
  code text primary key,
  khoan int not null,
  khoan_name text,
  content text not null,
  unit_id uuid references units(id),
  note text,
  sort int
);

-- ---------- HÀM HỖ TRỢ PHÂN QUYỀN ----------
create or replace function app_me() returns uuid language sql stable security definer set search_path = public as
$$ select id from staff where auth_id = auth.uid() and active $$;

create or replace function app_role() returns text language sql stable security definer set search_path = public as
$$ select coalesce((select role from staff where auth_id = auth.uid() and active), 'none') $$;

create or replace function app_unit() returns uuid language sql stable security definer set search_path = public as
$$ select unit_id from staff where auth_id = auth.uid() and active $$;

-- Lãnh đạo quản lý đơn vị: TP (mọi đơn vị) hoặc Phó TP phụ trách đơn vị đó
create or replace function app_manages(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select app_role() = 'truong_phong'
       or (app_role() = 'pho_truong_phong' and exists (select 1 from units where id = u and leader_id = app_me())) $$;

-- Được xem toàn bộ công việc của đơn vị: TP và các Phó TP (bức tranh toàn Phòng, chỉ xem với mảng khác) hoặc Tổ trưởng của đơn vị
create or replace function app_sees_unit(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select app_manages(u) or app_role() = 'pho_truong_phong' or (app_role() = 'to_truong' and app_unit() = u) $$;

-- Được nhắc việc: lãnh đạo quản lý đơn vị hoặc Tổ trưởng của đơn vị
create or replace function app_reminds_unit(u uuid) returns boolean language sql stable security definer set search_path = public as
$$ select app_manages(u) or (app_role() = 'to_truong' and app_unit() = u) $$;

-- ---------- LIÊN KẾT TÀI KHOẢN ĐĂNG KÝ VỚI DANH SÁCH CÁN BỘ ----------
create or replace function link_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update staff set auth_id = new.id where lower(email) = lower(new.email) and auth_id is null;
  if not found then
    insert into staff (auth_id, email, full_name, role, active)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'cho_kich_hoat', true);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function link_new_user();

-- ---------- RÀNG BUỘC NGHIỆP VỤ BẰNG TRIGGER ----------
-- Cán bộ/Tổ trưởng không tự duyệt việc; chỉ lãnh đạo quản lý đơn vị mới đổi trạng thái duyệt
create or replace function guard_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not app_manages(new.unit_id) then
    if tg_op = 'INSERT' then
      new.approval := 'cho_duyet'; new.approved_by := null; new.created_by := app_me();
    else
      if old.approval <> 'cho_duyet' then raise exception 'Chỉ lãnh đạo được sửa việc đã duyệt'; end if;
      new.approval := 'cho_duyet'; new.approved_by := null; new.unit_id := old.unit_id; new.created_by := old.created_by;
    end if;
  else
    if new.approval = 'da_duyet' and (tg_op = 'INSERT' or old.approval <> 'da_duyet') then new.approved_by := app_me(); end if;
    if tg_op = 'INSERT' and new.created_by is null then new.created_by := app_me(); end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_guard_task on tasks;
create trigger trg_guard_task before insert or update on tasks for each row execute function guard_task();

-- Chỉ lãnh đạo được chấm điểm đánh giá; cán bộ chỉ cập nhật tiến độ
create or replace function guard_progress() returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select unit_id into u from tasks where id = new.task_id;
  if not app_manages(u) then
    if tg_op = 'INSERT' then new.leader_score := null; new.leader_note := null;
    else new.leader_score := old.leader_score; new.leader_note := old.leader_note; end if;
  end if;
  new.updated_by := app_me(); new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_guard_progress on progress;
create trigger trg_guard_progress before insert or update on progress for each row execute function guard_progress();

-- ---------- ROW LEVEL SECURITY ----------
alter table units enable row level security;
alter table staff enable row level security;
alter table tasks enable row level security;
alter table progress enable row level security;
alter table reminders enable row level security;
alter table qd_duties enable row level security;

-- units, qd_duties: mọi cán bộ đã kích hoạt xem; chỉ TP sửa
drop policy if exists units_r on units;     create policy units_r on units for select using (app_role() <> 'none');
drop policy if exists units_w on units;     create policy units_w on units for all using (app_role() = 'truong_phong') with check (app_role() = 'truong_phong');
drop policy if exists duties_r on qd_duties; create policy duties_r on qd_duties for select using (app_role() not in ('none','cho_kich_hoat'));
drop policy if exists duties_w on qd_duties; create policy duties_w on qd_duties for all using (app_role() = 'truong_phong') with check (app_role() = 'truong_phong');

-- staff: mọi người xem danh bạ (để hiển thị tên); chỉ TP thêm/sửa/xóa
drop policy if exists staff_r on staff; create policy staff_r on staff for select using (app_role() <> 'none');
drop policy if exists staff_w on staff; create policy staff_w on staff for all using (app_role() = 'truong_phong') with check (app_role() = 'truong_phong');

-- tasks
drop policy if exists tasks_r on tasks;
create policy tasks_r on tasks for select using (app_sees_unit(unit_id) or owner_id = app_me() or created_by = app_me());
drop policy if exists tasks_i on tasks;
create policy tasks_i on tasks for insert with check (
  app_manages(unit_id)
  or (app_role() = 'to_truong' and unit_id = app_unit())
  or (app_role() = 'can_bo' and owner_id = app_me() and unit_id = app_unit()));
drop policy if exists tasks_u on tasks;
create policy tasks_u on tasks for update using (app_manages(unit_id) or (created_by = app_me() and approval = 'cho_duyet'))
  with check (app_manages(unit_id) or created_by = app_me());
drop policy if exists tasks_d on tasks;
create policy tasks_d on tasks for delete using (app_manages(unit_id) or (created_by = app_me() and approval = 'cho_duyet'));

-- progress: xem theo quyền xem việc; cán bộ chủ trì cập nhật; lãnh đạo chấm điểm
drop policy if exists prog_r on progress;
create policy prog_r on progress for select using (exists (select 1 from tasks t where t.id = task_id));
drop policy if exists prog_w on progress;
create policy prog_w on progress for insert with check (exists (select 1 from tasks t where t.id = task_id and (t.owner_id = app_me() or app_manages(t.unit_id))));
drop policy if exists prog_u on progress;
create policy prog_u on progress for update using (exists (select 1 from tasks t where t.id = task_id and (t.owner_id = app_me() or app_manages(t.unit_id))));

-- reminders: người gửi, người nhận và lãnh đạo/tổ trưởng của đơn vị xem; lãnh đạo & tổ trưởng gửi
drop policy if exists rem_r on reminders;
create policy rem_r on reminders for select using (to_id = app_me() or from_id = app_me()
  or exists (select 1 from tasks t where t.id = task_id and app_sees_unit(t.unit_id)));
drop policy if exists rem_i on reminders;
create policy rem_i on reminders for insert with check (from_id = app_me()
  and exists (select 1 from tasks t where t.id = task_id and app_reminds_unit(t.unit_id)));
drop policy if exists rem_u on reminders;
create policy rem_u on reminders for update using (to_id = app_me());

-- ---------- BÁO CÁO GIAO BAN ĐỊNH KỲ (cá nhân & Tổ) ----------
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

-- ---------- VIỆC TỰ KÊ KHAI (T8–T12/2026) – ghi đè guard_task & chính sách sửa/xóa ở trên ----------
alter table tasks drop constraint if exists tasks_kind_check;
alter table tasks add constraint tasks_kind_check check (kind in ('dinh_ky','dot_xuat','giao_viec','ke_khai'));

-- Giai đoạn được tự kê khai (đổi tại đây nếu cần)
create or replace function app_kk_ok(y int, ms int[]) returns boolean language sql immutable as
$$ select y = 2026 and cardinality(ms) > 0 and ms <@ array[8,9,10,11,12] $$;

create or replace function guard_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not app_manages(new.unit_id) then
    if new.kind = 'ke_khai' then
      -- Việc tự kê khai: của chính cán bộ, đúng giai đoạn => ghi nhận ngay, không qua duyệt
      if new.owner_id is distinct from app_me() or not app_kk_ok(new.year, new.months) then
        raise exception 'Việc tự kê khai chỉ dành cho chính cán bộ, trong giai đoạn T8–T12/2026';
      end if;
      if tg_op = 'INSERT' then new.created_by := app_me();
      else
        if old.kind <> 'ke_khai' or old.created_by is distinct from app_me() then raise exception 'Không được sửa việc này'; end if;
        new.unit_id := old.unit_id; new.created_by := old.created_by;
      end if;
      new.approval := 'da_duyet'; new.approved_by := null;
    elsif tg_op = 'INSERT' then
      new.approval := 'cho_duyet'; new.approved_by := null; new.created_by := app_me();
    else
      if old.approval <> 'cho_duyet' then raise exception 'Chỉ lãnh đạo được sửa việc đã duyệt'; end if;
      new.approval := 'cho_duyet'; new.approved_by := null; new.unit_id := old.unit_id; new.created_by := old.created_by;
    end if;
  else
    if new.approval = 'da_duyet' and (tg_op = 'INSERT' or old.approval <> 'da_duyet') then new.approved_by := app_me(); end if;
    if tg_op = 'INSERT' and new.created_by is null then new.created_by := app_me(); end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop policy if exists tasks_u on tasks;
create policy tasks_u on tasks for update
  using (app_manages(unit_id) or (created_by = app_me() and approval = 'cho_duyet') or (kind = 'ke_khai' and owner_id = app_me() and created_by = app_me()))
  with check (app_manages(unit_id) or created_by = app_me());
drop policy if exists tasks_d on tasks;
create policy tasks_d on tasks for delete
  using (app_manages(unit_id) or (created_by = app_me() and approval = 'cho_duyet') or (kind = 'ke_khai' and owner_id = app_me() and created_by = app_me()));
grant execute on function app_kk_ok(int, int[]) to anon, authenticated;

-- ---------- CẤP QUYỀN TRUY CẬP API (dữ liệu vẫn được bảo vệ bằng RLS ở trên) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to anon, authenticated;
