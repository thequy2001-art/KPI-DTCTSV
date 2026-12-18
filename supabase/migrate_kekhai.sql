-- =====================================================================
--  BỔ SUNG: CÁN BỘ TỰ KÊ KHAI VIỆC ĐÃ LÀM (T8–T12/2026, năm học 2026–2027)
--  Chạy 1 lần trong SQL Editor; an toàn khi chạy lại; không đổi dữ liệu hiện có
-- =====================================================================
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
