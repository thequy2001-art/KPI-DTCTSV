// =====================================================================
//  Lớp dữ liệu: DemoStore (localStorage) và CloudStore (Supabase)
//  Cả hai dùng chung bộ quy tắc phân quyền Perm (Cloud còn được RLS bảo vệ tại máy chủ)
// =====================================================================
(function () {
  const ROLE_LABEL = {
    truong_phong: 'Trưởng phòng', pho_truong_phong: 'Phó Trưởng phòng', to_truong: 'Tổ trưởng',
    can_bo: 'Cán bộ', cho_kich_hoat: 'Chờ kích hoạt'
  };

  const Perm = {
    manages(u, unitId, db) {
      if (!u) return false;
      if (u.role === 'truong_phong') return true;
      if (u.role !== 'pho_truong_phong') return false;
      const un = db.units.find(x => x.id === unitId);
      return !!un && un.leader_id === u.id;
    },
    // TP & Phó TP xem được bức tranh toàn Phòng (chỉ xem); Tổ trưởng xem toàn Tổ
    seesUnit(u, unitId, db) { return Perm.manages(u, unitId, db) || u.role === 'pho_truong_phong' || (u.role === 'to_truong' && u.unit_id === unitId); },
    seesTask(u, t, db) { return Perm.seesUnit(u, t.unit_id, db) || t.owner_id === u.id || t.created_by === u.id; },
    canEditTask(u, t, db) { return Perm.manages(u, t.unit_id, db) || (t.created_by === u.id && t.approval === 'cho_duyet'); },
    canDeleteTask(u, t, db) { return Perm.canEditTask(u, t, db); },
    canApprove(u, t, db) { return Perm.manages(u, t.unit_id, db); },
    canUpdateProgress(u, t, db) { return t.owner_id === u.id || Perm.manages(u, t.unit_id, db); },
    canScore(u, t, db) { return Perm.manages(u, t.unit_id, db); },
    canRemind(u, t, db) { return Perm.manages(u, t.unit_id, db) || (u.role === 'to_truong' && u.unit_id === t.unit_id); },
    canCreateIn(u, unitId, db) {
      return Perm.manages(u, unitId, db) || (['to_truong', 'can_bo'].includes(u.role) && u.unit_id === unitId);
    },
    isLeader(u) { return u && ['truong_phong', 'pho_truong_phong'].includes(u.role); },
    canManageStaff(u) { return u && u.role === 'truong_phong'; },
    managedUnits(u, db) { return db.units.filter(x => Perm.manages(u, x.id, db)); },
    visibleUnits(u, db) { return db.units.filter(x => Perm.seesUnit(u, x.id, db) || x.id === u.unit_id); }
  };

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const clone = o => JSON.parse(JSON.stringify(o));

  // ------------------------------------------------------------------
  //  DEMO: toàn bộ dữ liệu nằm trong localStorage của trình duyệt
  // ------------------------------------------------------------------
  class DemoStore {
    constructor() { this.mode = 'demo'; this.KEY = 'kpi_dtctsv_demo_v1'; this.SKEY = 'kpi_dtctsv_demo_session'; }
    async init() {
      const raw = localStorage.getItem(this.KEY);
      this.all = raw ? JSON.parse(raw) : null;
      // Dữ liệu khởi tạo thay đổi (phiên bản mới) => nạp lại dữ liệu demo gốc
      if (!this.all || this.all.seedVersion !== window.SEED.version) { this.all = this._fresh(); localStorage.removeItem(this.SKEY); this._save(); }
    }
    _fresh() {
      const s = clone(window.SEED);
      return { seedVersion: s.version, units: s.units, staff: s.staff, tasks: s.tasks, duties: s.duties, progress: [], reminders: [], settings: { fakeToday: null } };
    }
    _save() { localStorage.setItem(this.KEY, JSON.stringify(this.all)); }
    reset() { localStorage.removeItem(this.KEY); localStorage.removeItem(this.SKEY); }
    me() { const id = localStorage.getItem(this.SKEY); return this.all.staff.find(s => s.id === id && s.active) || null; }
    async login(staffId) { localStorage.setItem(this.SKEY, staffId); return this.me(); }
    async logout() { localStorage.removeItem(this.SKEY); }
    async load() {
      const u = this.me(); const a = this.all;
      const ctx = { units: a.units };
      const tasks = a.tasks.filter(t => Perm.seesTask(u, t, ctx));
      const ids = new Set(tasks.map(t => t.id));
      return clone({
        units: a.units, staff: a.staff, duties: a.duties, tasks,
        progress: a.progress.filter(p => ids.has(p.task_id)),
        reminders: a.reminders.filter(r => r.to_id === u.id || r.from_id === u.id || ids.has(r.task_id)),
        settings: a.settings
      });
    }
    _deny(msg) { throw new Error(msg || 'Bạn không có quyền thực hiện thao tác này'); }
    async upsertTask(t) {
      const u = this.me(); const ctx = { units: this.all.units };
      const old = this.all.tasks.find(x => x.id === t.id);
      const mgr = Perm.manages(u, t.unit_id, ctx);
      if (old) {
        if (!Perm.canEditTask(u, old, ctx)) this._deny();
        if (!mgr) { t.approval = 'cho_duyet'; t.approved_by = null; t.unit_id = old.unit_id; t.created_by = old.created_by; }
        else if (t.approval === 'da_duyet' && old.approval !== 'da_duyet') t.approved_by = u.id;
        Object.assign(old, t, { updated_at: new Date().toISOString() });
      } else {
        if (!Perm.canCreateIn(u, t.unit_id, ctx)) this._deny();
        if (u.role === 'can_bo' && t.owner_id !== u.id) this._deny('Cán bộ chỉ đề xuất việc cho chính mình');
        t.id = t.id || uuid(); t.created_by = u.id; t.created_at = new Date().toISOString();
        if (!mgr) { t.approval = 'cho_duyet'; t.approved_by = null; }
        else if (t.approval === 'da_duyet') t.approved_by = u.id;
        this.all.tasks.push(t);
      }
      this._save(); return clone(t);
    }
    async deleteTask(id) {
      const u = this.me(); const t = this.all.tasks.find(x => x.id === id);
      if (!t || !Perm.canDeleteTask(u, t, { units: this.all.units })) this._deny();
      this.all.tasks = this.all.tasks.filter(x => x.id !== id);
      this.all.progress = this.all.progress.filter(p => p.task_id !== id);
      this.all.reminders = this.all.reminders.filter(r => r.task_id !== id);
      this._save();
    }
    async upsertProgress(p) {
      const u = this.me(); const ctx = { units: this.all.units };
      const t = this.all.tasks.find(x => x.id === p.task_id);
      if (!t || !Perm.canUpdateProgress(u, t, ctx)) this._deny();
      let old = this.all.progress.find(x => x.task_id === p.task_id && x.year === p.year && x.month === p.month);
      if (!Perm.canScore(u, t, ctx)) { p.leader_score = old ? old.leader_score : null; p.leader_note = old ? old.leader_note : null; }
      p.updated_by = u.id; p.updated_at = new Date().toISOString();
      if (old) Object.assign(old, p); else { p.id = uuid(); this.all.progress.push(p); old = p; }
      this._save(); return clone(old);
    }
    async upsertStaff(s) {
      if (!Perm.canManageStaff(this.me())) this._deny();
      const old = this.all.staff.find(x => x.id === s.id);
      if (old) Object.assign(old, s); else { s.id = uuid(); this.all.staff.push(s); }
      this._save();
    }
    async deleteStaff(id) {
      if (!Perm.canManageStaff(this.me())) this._deny();
      if (this.all.tasks.some(t => t.owner_id === id)) this._deny('Cán bộ đang có việc được giao – hãy chuyển việc hoặc đặt "Ngừng hoạt động"');
      this.all.staff = this.all.staff.filter(x => x.id !== id); this._save();
    }
    async upsertUnit(un) {
      if (!Perm.canManageStaff(this.me())) this._deny();
      const old = this.all.units.find(x => x.id === un.id);
      if (old) Object.assign(old, un); else { un.id = uuid(); this.all.units.push(un); }
      this._save();
    }
    async upsertDuty(d) {
      if (!Perm.canManageStaff(this.me())) this._deny();
      const old = this.all.duties.find(x => x.code === d.code);
      if (old) Object.assign(old, d); else this.all.duties.push(d);
      this._save();
    }
    async addReminder(r) {
      const u = this.me(); const t = this.all.tasks.find(x => x.id === r.task_id);
      if (!t || !Perm.canRemind(u, t, { units: this.all.units })) this._deny();
      Object.assign(r, { id: uuid(), from_id: u.id, is_read: false, created_at: new Date().toISOString() });
      this.all.reminders.push(r); this._save();
    }
    async markRead(id) {
      const r = this.all.reminders.find(x => x.id === id);
      if (r && r.to_id === this.me().id) { r.is_read = true; this._save(); }
    }
    async setSetting(k, v) { this.all.settings[k] = v; this._save(); }
  }

  // ------------------------------------------------------------------
  //  CLOUD: Supabase (Postgres + Auth + RLS)
  // ------------------------------------------------------------------
  class CloudStore {
    constructor(cfg) { this.mode = 'cloud'; this.cfg = cfg; }
    async init() {
      this.sb = window.supabase.createClient(this.cfg.SUPABASE_URL, this.cfg.SUPABASE_ANON_KEY);
      const { data } = await this.sb.auth.getSession();
      this.session = data.session;
      this._me = this.session ? await this._fetchMe() : null;
    }
    async _fetchMe() {
      const { data, error } = await this.sb.from('staff').select('*').eq('auth_id', this.session.user.id).maybeSingle();
      if (error) throw error; return data;
    }
    me() { return this._me && this._me.active ? this._me : null; }
    pendingAccount() { return this._me && this._me.role === 'cho_kich_hoat'; }
    async login(email, password) {
      const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Sai email hoặc mật khẩu' : error.message);
      this.session = data.session; this._me = await this._fetchMe(); return this.me();
    }
    async signup(email, password, full_name) {
      const { error } = await this.sb.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: location.href.split('#')[0] } });
      if (error) throw error;
    }
    async resetPassword(email) {
      const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
      if (error) throw error;
    }
    async updatePassword(pw) { const { error } = await this.sb.auth.updateUser({ password: pw }); if (error) throw error; }
    async logout() { await this.sb.auth.signOut(); this.session = null; this._me = null; }
    async _all(table, order) {
      let out = [], from = 0; const step = 1000;
      for (;;) {
        let q = this.sb.from(table).select('*').range(from, from + step - 1);
        if (order) q = q.order(order);
        const { data, error } = await q; if (error) throw error;
        out = out.concat(data); if (data.length < step) break; from += step;
      }
      return out;
    }
    async load() {
      const [units, staff, tasks, progress, reminders, duties] = await Promise.all([
        this._all('units'), this._all('staff'), this._all('tasks'), this._all('progress'), this._all('reminders'), this._all('qd_duties', 'sort')]);
      return { units, staff, tasks, progress, reminders, duties, settings: {} };
    }
    _chk(r) { if (r.error) throw new Error(r.error.message); return r.data; }
    async upsertTask(t) {
      const row = Object.assign({}, t); delete row.created_at; delete row.updated_at;
      if (!row.id) delete row.id;
      return this._chk(await this.sb.from('tasks').upsert(row).select().single());
    }
    async deleteTask(id) { this._chk(await this.sb.from('tasks').delete().eq('id', id)); }
    async upsertProgress(p) {
      const row = Object.assign({}, p); delete row.id; delete row.updated_at; delete row.updated_by;
      return this._chk(await this.sb.from('progress').upsert(row, { onConflict: 'task_id,year,month' }).select().single());
    }
    async upsertStaff(s) {
      const row = Object.assign({}, s); delete row.created_at; if (!row.id) delete row.id;
      if (row.email === '') row.email = null;
      this._chk(await this.sb.from('staff').upsert(row));
    }
    async deleteStaff(id) { this._chk(await this.sb.from('staff').delete().eq('id', id)); }
    async upsertUnit(u) { const row = Object.assign({}, u); if (!row.id) delete row.id; this._chk(await this.sb.from('units').upsert(row)); }
    async upsertDuty(d) { this._chk(await this.sb.from('qd_duties').upsert(d)); }
    async addReminder(r) { r.from_id = this.me().id; this._chk(await this.sb.from('reminders').insert(r)); }
    async markRead(id) { this._chk(await this.sb.from('reminders').update({ is_read: true }).eq('id', id)); }
    async setSetting() { }
  }

  window.KPI = { Perm, ROLE_LABEL, DemoStore, CloudStore, uuid };
})();
