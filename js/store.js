// =====================================================================
//  Lớp dữ liệu: DemoStore (localStorage), LocalStore (máy chủ nội bộ) và CloudStore (Supabase)
//  Cả hai dùng chung bộ quy tắc phân quyền Perm (Cloud còn được RLS bảo vệ tại máy chủ)
// =====================================================================
(function () {
  const ROLE_LABEL = {
    truong_phong: 'Lãnh đạo phụ trách', pho_truong_phong: 'Phó Trưởng phòng', to_truong: 'Tổ trưởng',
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
    // ---- Đề xuất điều chỉnh kế hoạch (thêm / sửa / bớt): Cán bộ → Tổ trưởng → Phó TP ----
    canProposeChange(u, t, db) { return !Perm.manages(u, t.unit_id, db) && (t.owner_id === u.id || (u.role === 'to_truong' && u.unit_id === t.unit_id)); },
    needsTT(u, unitId, db) { return u.role === 'can_bo' && (db.staff || []).some(s => s.active && s.role === 'to_truong' && s.unit_id === unitId); },
    canReviewChange(u, c, db) {
      if (c.status === 'cho_tt') return u.role === 'to_truong' && u.unit_id === c.unit_id && c.created_by !== u.id;
      if (c.status === 'cho_ptp') return Perm.manages(u, c.unit_id, db);
      return false;
    },
    seesChange(u, c, db) { return c.created_by === u.id || c.owner_id === u.id || Perm.seesUnit(u, c.unit_id, db); },
    isLeader(u) { return u && ['truong_phong', 'pho_truong_phong'].includes(u.role); },
    canManageStaff(u) { return u && u.role === 'truong_phong'; },
    managedUnits(u, db) { return db.units.filter(x => Perm.manages(u, x.id, db)); },
    visibleUnits(u, db) { return db.units.filter(x => Perm.seesUnit(u, x.id, db) || x.id === u.unit_id); }
  };

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const clone = o => JSON.parse(JSON.stringify(o));
  // Các trường của đầu việc được phép điều chỉnh qua đề xuất
  const EDITABLE = ['title', 'code', 'kind', 'level', 'kpi_weight', 'owner_id', 'months', 'due_day', 'deadline_text', 'due_date', 'description', 'output', 'collaborators', 'qd_codes', 'schedule', 'duration', 'linh_vuc'];
  const CH_TYPE = { them: 'Thêm việc', sua: 'Điều chỉnh', bot: 'Bớt việc' };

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
      this.all.changes = this.all.changes || [];
    }
    _fresh() {
      const s = clone(window.SEED);
      return { seedVersion: s.version, units: s.units, staff: s.staff, tasks: s.tasks, duties: s.duties, progress: [], reminders: [], changes: [], settings: { fakeToday: null } };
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
        changes: (a.changes || []).filter(c => Perm.seesChange(u, c, a)),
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

    // ---------- Đề xuất điều chỉnh kế hoạch ----------
    _notify(toIds, msg, c) {
      const u = this.me();
      [...new Set(toIds.filter(x => x && x !== u.id))].forEach(to => this.all.reminders.push({ id: uuid(), task_id: c.task_id || null, change_id: c.id, from_id: u.id, to_id: to, message: msg, is_read: false, created_at: new Date().toISOString() }));
    }
    _nextReviewers(c) {
      const a = this.all;
      if (c.status === 'cho_tt') return a.staff.filter(s => s.active && s.role === 'to_truong' && s.unit_id === c.unit_id).map(s => s.id);
      const un = a.units.find(x => x.id === c.unit_id); return un && un.leader_id ? [un.leader_id] : a.staff.filter(s => s.active && s.role === 'truong_phong').map(s => s.id);
    }
    _chTitle(c) { const t = this.all.tasks.find(x => x.id === c.task_id); return (c.proposed && c.proposed.title) || (t && t.title) || ''; }
    _applyChange(c) {
      const u = this.me(), nowS = new Date().toISOString();
      if (c.type === 'them') {
        const t = Object.assign({}, c.proposed, { id: uuid(), unit_id: c.unit_id, approval: 'da_duyet', approval_note: null, created_by: c.created_by, approved_by: u.id, created_at: nowS });
        this.all.tasks.push(t); c.task_id = t.id; return;
      }
      const t = this.all.tasks.find(x => x.id === c.task_id); if (!t) this._deny('Đầu việc không còn tồn tại');
      if (c.type === 'bot') { t.approval = 'huy'; t.approval_note = 'Bớt theo đề xuất' + (c.reason ? ': ' + c.reason : ''); t.updated_at = nowS; return; }
      EDITABLE.forEach(k => { if (c.proposed && k in c.proposed) t[k] = c.proposed[k]; });
      t.updated_at = nowS; t.approved_by = u.id;
    }
    async addChange(c) {
      const u = this.me(), a = this.all;
      c.type = ['them', 'sua', 'bot'].includes(c.type) ? c.type : 'them';
      if (c.type === 'them') {
        if (!c.proposed) this._deny('Thiếu nội dung đề xuất');
        if (!Perm.canCreateIn(u, c.unit_id, a)) this._deny();
        if (u.role === 'can_bo' && c.proposed.owner_id !== u.id) this._deny('Cán bộ chỉ đề xuất việc cho chính mình');
        c.task_id = null; c.owner_id = c.proposed.owner_id; c.year = c.proposed.year;
      } else {
        const t = a.tasks.find(x => x.id === c.task_id);
        if (!t || t.approval !== 'da_duyet') this._deny('Không tìm thấy đầu việc đang thực hiện');
        if (!Perm.canProposeChange(u, t, a)) this._deny();
        if (a.changes.some(x => x.task_id === t.id && ['cho_tt', 'cho_ptp'].includes(x.status))) this._deny('Đầu việc này đang có một đề xuất chờ duyệt');
        c.unit_id = t.unit_id; c.owner_id = t.owner_id; c.year = t.year;
        c.before = {}; EDITABLE.forEach(k => { c.before[k] = t[k] == null ? null : JSON.parse(JSON.stringify(t[k])); });
        if (c.type === 'bot') c.proposed = null;
        else if (u.role === 'can_bo') c.proposed.owner_id = t.owner_id;
      }
      Object.assign(c, { id: uuid(), created_by: u.id, created_at: new Date().toISOString() });
      if (Perm.manages(u, c.unit_id, a)) {               // Lãnh đạo tự điều chỉnh: áp dụng ngay
        this._applyChange(c); c.status = 'da_duyet'; c.ptp_by = u.id; c.ptp_at = c.created_at;
      } else {
        c.status = Perm.needsTT(u, c.unit_id, a) ? 'cho_tt' : 'cho_ptp';
        this._notify(this._nextReviewers(c), `${u.full_name} đề xuất ${CH_TYPE[c.type].toLowerCase()} "${this._chTitle(c)}" – chờ ${c.status === 'cho_tt' ? 'Tổ trưởng' : 'Phó Trưởng phòng'} duyệt.`, c);
      }
      a.changes.push(c); this._save(); return clone(c);
    }
    async reviewChange(id, ok, note, patch) {
      const u = this.me(), a = this.all, c = a.changes.find(x => x.id === id);
      if (!c || !Perm.canReviewChange(u, c, a)) this._deny();
      const nowS = new Date().toISOString(), lvl = c.status === 'cho_tt' ? 'tt' : 'ptp', who = lvl === 'tt' ? 'Tổ trưởng' : 'Phó Trưởng phòng';
      c[lvl + '_by'] = u.id; c[lvl + '_at'] = nowS; c[lvl + '_note'] = note || null;
      const title = this._chTitle(c), kind = CH_TYPE[c.type].toLowerCase();
      if (!ok) {
        c.status = 'tu_choi';
        this._notify([c.created_by, c.owner_id], `${who} ${u.full_name} KHÔNG DUYỆT đề xuất ${kind} "${title}"${note ? '. Lý do: ' + note : ''}.`, c);
      } else if (lvl === 'tt') {
        c.status = 'cho_ptp';
        this._notify(this._nextReviewers(c), `Tổ trưởng ${u.full_name} đã duyệt đề xuất ${kind} "${title}" của ${(a.staff.find(s => s.id === c.created_by) || {}).full_name || ''} – chờ Phó TP duyệt.`, c);
        this._notify([c.created_by], `Tổ trưởng đã duyệt đề xuất ${kind} "${title}", đang chờ Phó Trưởng phòng duyệt.`, c);
      } else {
        if (patch && c.proposed && patch.kpi_weight != null && patch.kpi_weight !== '') c.proposed.kpi_weight = Math.max(0, Math.min(100, +patch.kpi_weight || 0));
        this._applyChange(c); c.status = 'da_duyet';
        this._notify([c.created_by, c.owner_id], `Phó TP ${u.full_name} đã DUYỆT đề xuất ${kind} "${title}". Kế hoạch đã được cập nhật.${note ? ' Ghi chú: ' + note : ''}`, c);
      }
      this._save(); return clone(c);
    }
    async cancelChange(id) {
      const u = this.me(), c = this.all.changes.find(x => x.id === id);
      if (!c || c.created_by !== u.id || !['cho_tt', 'cho_ptp'].includes(c.status)) this._deny('Chỉ người đề xuất được rút đề xuất đang chờ duyệt');
      this.all.changes = this.all.changes.filter(x => x.id !== id);
      this.all.reminders = this.all.reminders.filter(r => r.change_id !== id);
      this._save();
    }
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
      return { units, staff, tasks, progress, reminders, duties, changes: [], settings: {} };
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
    async addChange() { throw new Error('Đề xuất điều chỉnh kế hoạch chưa hỗ trợ ở chế độ Supabase – hãy dùng máy chủ nội bộ'); }
    async reviewChange() { return this.addChange(); }
    async cancelChange() { return this.addChange(); }
  }

  // ------------------------------------------------------------------
  //  LOCAL: máy chủ nội bộ (server/server.js) – dữ liệu tập trung trên máy chủ của Phòng
  // ------------------------------------------------------------------
  class LocalStore {
    constructor() { this.mode = 'local'; this.TK = 'kpi_dtctsv_token'; this._me = null; }
    static async detect() {
      if (location.protocol === 'file:') return false;
      try {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 3000);
        const r = await fetch('api/ping', { cache: 'no-store', signal: ctl.signal }); clearTimeout(tm);
        if (!r.ok) return false; const j = await r.json(); return !!j && j.app === 'kpi-dtctsv';
      } catch (e) { return false; }
    }
    async _post(path, body) {
      const tok = localStorage.getItem(this.TK); const h = { 'Content-Type': 'application/json' };
      if (tok) h.Authorization = 'Bearer ' + tok;
      let r;
      try { r = await fetch('api/' + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}) }); }
      catch (e) { throw new Error('Không kết nối được máy chủ KPI – kiểm tra máy chủ đã bật và cùng mạng'); }
      const j = await r.json().catch(() => ({ error: 'Máy chủ phản hồi không hợp lệ (' + r.status + ')' }));
      if (r.status === 401 && path === 'call') { localStorage.removeItem(this.TK); this._me = null; setTimeout(() => location.reload(), 1500); }
      if (!r.ok || j.error) throw new Error(j.error || ('Lỗi ' + r.status));
      return j.result;
    }
    call(op, ...args) { return this._post('call', { op, args }); }
    async init() { if (localStorage.getItem(this.TK)) { try { this._me = await this.call('me'); } catch (e) { this._me = null; } } }
    me() { return this._me && this._me.active ? this._me : null; }
    mustChange() { return !!(this._me && this._me.must_change); }
    async login(username, password) { const r = await this._post('login', { username, password }); localStorage.setItem(this.TK, r.token); this._me = r.me; return this.me(); }
    async logout() { try { await this._post('logout'); } catch (e) { } localStorage.removeItem(this.TK); this._me = null; }
    async load() { const d = await this.call('load'); this._me = d.me; delete d.me; d.settings = d.settings || {}; d.changes = d.changes || []; return d; }
    upsertTask(t) { return this.call('upsertTask', t); }
    deleteTask(id) { return this.call('deleteTask', id); }
    upsertProgress(p) { return this.call('upsertProgress', p); }
    upsertStaff(s) { return this.call('upsertStaff', s); }
    deleteStaff(id) { return this.call('deleteStaff', id); }
    upsertUnit(u) { return this.call('upsertUnit', u); }
    upsertDuty(d) { return this.call('upsertDuty', d); }
    addReminder(r) { return this.call('addReminder', r); }
    markRead(id) { return this.call('markRead', id); }
    resetStaffPassword(id) { return this.call('resetPassword', id); }
    addChange(c) { return this.call('addChange', c); }
    reviewChange(id, ok, note, patch) { return this.call('reviewChange', id, ok, note, patch); }
    cancelChange(id) { return this.call('cancelChange', id); }
    async updatePassword(pw, oldPw) { this._me = await this.call('changePassword', oldPw, pw); }
    async setSetting() { }
  }

  window.KPI = { Perm, ROLE_LABEL, DemoStore, CloudStore, LocalStore, uuid, EDITABLE, CH_TYPE };
})();
