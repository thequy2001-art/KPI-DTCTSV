// =====================================================================
//  ỨNG DỤNG QUẢN LÝ CÔNG VIỆC & KPI – PHÒNG ĐÀO TẠO VÀ CÔNG TÁC SINH VIÊN
// =====================================================================
(function () {
  const C = window.APP_CONFIG;
  const { Perm, ROLE_LABEL, DemoStore, CloudStore, LocalStore, CH_TYPE } = window.KPI;
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DAY = 86400000;
  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const ST = {
    xong: 'Hoàn thành', xong_tre: 'Hoàn thành trễ', dang: 'Đang thực hiện', tre: 'Quá hạn', sap_han: 'Sắp đến hạn', chua: 'Chưa đến hạn'
  };
  const KIND = { dinh_ky: 'Định kỳ', dot_xuat: 'Đột xuất', giao_viec: 'Giao việc', ke_khai: 'Tự kê khai' };
  const APPR = { cho_duyet: 'Chờ duyệt', da_duyet: 'Đã duyệt', tu_choi: 'Từ chối', huy: 'Đã bớt' };
  const CH_ST = { cho_tt: 'Chờ Tổ trưởng duyệt', cho_ptp: 'Chờ Lãnh đạo duyệt', da_duyet: 'Đã duyệt', tu_choi: 'Không duyệt' };
  const CH_CLS = { cho_tt: 's-sap_han', cho_ptp: 's-dang', da_duyet: 's-xong', tu_choi: 's-tre' };
  const LEVEL = { 1: 'Mức 1 – Rất quan trọng', 2: 'Mức 2 – Quan trọng', 3: 'Mức 3 – Thường xuyên' };

  const LV = C.LINH_VUC, LV_KEYS = ['ctsv', 'ts'];
  const lvOf = t => (t.linh_vuc && LV[t.linh_vuc]) ? t.linh_vuc : ((C.LV_BY_CODE || {})[t.code] ||
    ((t.qd_codes || []).some(c => /^10\.3\./.test(c)) && !(t.qd_codes || []).some(c => /^10\.7\./.test(c)) ? 'ts' : 'ctsv'));
  const lvChip = t => { const k = lvOf(t); return `<span class="chip lvc lv-${k}">${LV[k].icon} ${esc(LV[k].short)}</span>`; };

  let store, db, me;
  const S = { lv: '', year: C.DEFAULT_YEAR, f: { unit: '', owner: '', level: '', kind: '', q: '' }, month: null, week: 0, kpi: 'y', qdK: '', qdGap: false, dashUnit: '' };

  // ---------------- tiện ích ----------------
  function toast(msg, err) {
    const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; clearTimeout(toast._t);
    toast._t = setTimeout(() => t.className = 'hidden', err ? 5000 : 2500);
  }
  async function act(fn, okMsg) {
    try { await fn(); if (okMsg) toast(okMsg); await reload(); } catch (e) { console.error(e); toast(e.message || String(e), true); }
  }
  function modal(title, body, foot, onMount) {
    const m = $('#modal'); m.classList.remove('hidden');
    m.querySelector('.box').innerHTML = `<div class="hd"><h3>${title}</h3><button class="btn ghost" data-act="close" aria-label="Đóng">✕</button></div>
      <div class="bd">${body}</div>${foot ? `<div class="ft">${foot}</div>` : ''}`;
    if (onMount) onMount(m.querySelector('.box'));
  }
  const closeModal = () => $('#modal').classList.add('hidden');
  const today = () => {
    const f = db && db.settings && db.settings.fakeToday;
    const d = f ? new Date(f + 'T00:00:00') : new Date(); d.setHours(0, 0, 0, 0); return d;
  };
  const fmt = d => d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const staff = id => db.staff.find(s => s.id === id) || { full_name: '—' };
  const unit = id => db.units.find(u => u.id === id) || { name: 'Chung (khoản 9)', code: '—' };
  const initials = n => (n || '?').split(' ').filter(Boolean).slice(-2).map(w => w[0]).join('').toUpperCase();
  const curMonth = () => { const t = today(); return t.getFullYear() === S.year ? t.getMonth() + 1 : (t.getFullYear() > S.year ? 12 : 1); };
  const chip = (cls, txt) => `<span class="chip ${cls}">${esc(txt)}</span>`;
  const stChip = s => chip('s-' + s, ST[s]);
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(label)}</option>`;

  // ---------------- tính trạng thái & điểm ----------------
  let PI = new Map();
  function indexProgress() { PI = new Map(); db.progress.forEach(p => PI.set(`${p.task_id}|${p.year}|${p.month}`, p)); }
  const rec = (t, m) => PI.get(`${t.id}|${t.year}|${m}`);
  const dueDate = (t, m) => new Date(t.year, m - 1, Math.min(t.due_day || 28, daysIn(t.year, m)));
  function status(t, m) {
    const r = rec(t, m), due = dueDate(t, m), td = today();
    if (r && r.status === 'xong') return r.done_date && new Date(r.done_date + 'T00:00:00') > due ? 'xong_tre' : 'xong';
    if (td > due) return 'tre';
    if (r && r.status === 'dang') return 'dang';
    if ((due - td) / DAY <= C.DUE_SOON_DAYS) return 'sap_han';
    return 'chua';
  }
  function score(t, m) {
    const r = rec(t, m);
    if (r && r.leader_score != null && r.leader_score !== '') return +r.leader_score;
    const s = status(t, m);
    if (s === 'xong') return C.SCORE.ON_TIME;
    if (s === 'xong_tre') return C.SCORE.LATE;
    if (s === 'tre') return Math.round(((r && r.percent) || 0) * C.SCORE.OVERDUE_FACTOR);
    return null; // chưa đến kỳ đánh giá
  }
  const grade = v => v == null ? null : C.GRADES.find(g => v >= g.min);
  const gradeHtml = v => { const g = grade(v); return g ? `<span class="grade ${g.cls}" title="${esc(g.label)}">${g.short}</span>` : '<span class="muted small">Chưa đến kỳ</span>'; };

  // Công việc đang hiệu lực (đã duyệt, đúng năm, trong phạm vi được xem)
  const liveAll = () => db.tasks.filter(t => t.year === S.year && t.approval === 'da_duyet');
  const live = () => liveAll().filter(t => !S.lv || lvOf(t) === S.lv);
  // Thanh chọn lĩnh vực: Toàn Tổ / Công tác sinh viên / Tuyển sinh
  function lvBar() {
    const all = liveAll(); const n = k => all.filter(t => lvOf(t) === k).length;
    const b = (k, label, cnt) => `<button class="${S.lv === k ? 'on' : ''} ${k ? 'lv-' + k : ''}" data-act="setLv" data-lv="${k}">${label}<small>${cnt}</small></button>`;
    return `<div class="lvbar" role="tablist" aria-label="Chọn lĩnh vực">${b('', '🏫 Toàn Tổ', all.length)}${LV_KEYS.map(k => b(k, LV[k].icon + ' ' + LV[k].label, n(k))).join('')}</div>`;
  }
  const LV_VIEWS = ['tong-quan', 'dieu-phoi', 'ke-hoach', 'thang-tuan', 'cua-toi', 'kpi', 'qd'];
  function applyF(list, f = S.f) {
    const q = (f.q || '').toLowerCase().trim();
    return list.filter(t => (!f.unit || t.unit_id === f.unit) && (!f.owner || t.owner_id === f.owner) &&
      (!f.level || String(t.level) === f.level) && (!f.kind || t.kind === f.kind) &&
      (!q || `${t.code} ${t.title} ${t.description} ${(t.qd_codes || []).join(' ')} ${staff(t.owner_id).full_name}`.toLowerCase().includes(q)));
  }
  const sortTasks = l => l.sort((a, b) => unit(a.unit_id).name.localeCompare(unit(b.unit_id).name) ||
    staff(a.owner_id).full_name.localeCompare(staff(b.owner_id).full_name) || a.level - b.level || String(a.code).localeCompare(String(b.code), 'vi', { numeric: true }));

  function kpiOf(staffId, months, tasks) {
    let sw = 0, ss = 0, n = 0, ok = 0, late = 0, over = 0;
    (tasks || live()).filter(t => t.owner_id === staffId && t.kind !== 'ke_khai').forEach(t => {
      const w = +t.kpi_weight > 0 ? +t.kpi_weight : 1;
      t.months.filter(m => months.includes(m)).forEach(m => {
        const sc = score(t, m); if (sc == null) return;
        const s = status(t, m); n++; sw += w; ss += w * sc;
        if (s === 'xong') ok++; else if (s === 'xong_tre') late++; else if (s === 'tre') over++;
      });
    });
    return { v: sw ? Math.round(ss / sw * 10) / 10 : null, n, ok, late, over };
  }
  const PERIODS = [['y', 'Cả năm (lũy kế)'], ['h1', '6 tháng đầu năm'], ['h2', '6 tháng cuối năm'], ['q1', 'Quý I'], ['q2', 'Quý II'], ['q3', 'Quý III'], ['q4', 'Quý IV']]
    .concat(MONTHS.map(m => ['m' + m, 'Tháng ' + m]));
  function periodMonths(p) {
    if (p === 'y') return MONTHS; if (p === 'h1') return [1, 2, 3, 4, 5, 6]; if (p === 'h2') return [7, 8, 9, 10, 11, 12];
    if (p[0] === 'q') { const q = +p[1]; return [q * 3 - 2, q * 3 - 1, q * 3]; } return [+p.slice(1)];
  }

  // ---------------- phạm vi theo vai trò ----------------
  const isLeader = () => Perm.isLeader(me);
  const visUnits = () => Perm.visibleUnits(me, db);
  function scopeStaff() {
    if (me.role === 'can_bo') return [me];
    const us = new Set(visUnits().map(u => u.id));
    const owners = new Set(live().map(t => t.owner_id));
    return db.staff.filter(s => s.active && (us.has(s.unit_id) || (owners.has(s.id) && s.id === me.id)))
      .filter(s => owners.has(s.id) || s.role === 'can_bo' || s.role === 'to_truong');
  }
  const pendingForMe = () => db.tasks.filter(t => t.approval === 'cho_duyet' && Perm.canApprove(me, t, db));
  const changesForMe = () => (db.changes || []).filter(c => Perm.canReviewChange(me, c, db));
  const pendingChangeOf = id => (db.changes || []).find(c => c.task_id === id && ['cho_tt', 'cho_ptp'].includes(c.status));
  const unreadForMe = () => db.reminders.filter(r => r.to_id === me.id && !r.is_read);

  // ---------------- điều hướng ----------------
  const NAV = [
    ['tong-quan', '📊', 'Tổng quan', () => me.role !== 'can_bo'],
    ['dieu-phoi', '🧭', 'Hệ thống quản lý và phân công nhiệm vụ', () => isLeader()],
    ['ke-hoach', '🗓️', 'Kế hoạch 12 tháng', () => true],
    ['thang-tuan', '📅', 'Theo tháng / tuần', () => true],
    ['cua-toi', '✅', 'Việc của tôi', () => true],
    ['duyet', '📝', 'Giao việc & duyệt', () => me.role !== 'can_bo'],
    ['bao-cao', '🗒️', 'Báo cáo giao ban', () => true],
    ['kpi', '🏆', 'Đánh giá KPI', () => true],
    ['qd', '📘', 'Đối chiếu QĐ 3269', () => true],
    ['nhac', '🔔', 'Nhắc việc', () => true],
    ['can-bo', '👥', 'Cán bộ & đơn vị', () => Perm.canManageStaff(me)],
    ['huong-dan', '❓', 'Hướng dẫn & quy tắc', () => true],
  ];
  const VIEWS = {};
  const PH_COLOR = ['butter', 'sage', 'coral', 'sky', 'pink', 'lilac'];
  const PH_EYEBROW = { 'tong-quan': 'BỨC TRANH TOÀN CẢNH', 'dieu-phoi': 'HỆ THỐNG QUẢN LÝ VÀ PHÂN CÔNG NHIỆM VỤ', 'ke-hoach': 'TỪNG THÁNG MỘT', 'thang-tuan': 'NHỊP LÀM VIỆC', 'cua-toi': 'CÔNG VIỆC CÁ NHÂN',
    'duyet': 'GIAO VIỆC · ĐỀ XUẤT', 'kpi': 'ĐÁNH GIÁ HIỆU QUẢ', 'bao-cao': 'BÁO CÁO ĐỊNH KỲ', 'qd': 'QĐ 3269/QĐ-ĐHSP', 'nhac': 'ĐÔN ĐỐC · NHẮC NHỞ', 'can-bo': 'QUẢN TRỊ HỆ THỐNG', 'huong-dan': 'QUY TẮC CHẤM ĐIỂM' };
  function route() {
    let v = (location.hash || '').replace('#/', '');
    const ok = NAV.find(n => n[0] === v && n[3]());
    if (!ok) v = me.role === 'can_bo' ? 'cua-toi' : 'tong-quan';
    S.view = v;
    const n = NAV.find(x => x[0] === v);
    $('#title').textContent = n[2];
    const vis = NAV.filter(x => x[3]()), idx = vis.findIndex(x => x[0] === v) + 1;
    const pend = pendingForMe().length + changesForMe().length, unread = unreadForMe().length;
    $('#nav').innerHTML = vis.map((x, i) => {
      const b = x[0] === 'duyet' && pend ? `<span class="badge">${pend}</span>` : x[0] === 'nhac' && unread ? `<span class="badge">${unread}</span>` : '';
      return `<a href="#/${x[0]}" class="${x[0] === v ? 'on' : ''}"><span class="ic">${String(i + 1).padStart(2, '0')}</span>${x[2]}${b}</a>`;
    }).join('');
    const bn = $('#bellN'); bn.textContent = unread; bn.classList.toggle('hidden', !unread);
    $('#side').classList.remove('open');
    const words = n[2].split(' '), cut = Math.max(1, words.length - (words.length > 3 ? 2 : 1));
    const head = `<div class="phead"><div class="ph-top"><span class="pill dark">${esc(PH_EYEBROW[v] || C.TEAM_NAME)}</span><span class="ph-no">${String(idx).padStart(2, '0')} / ${String(vis.length).padStart(2, '0')}</span></div>
      <h1>${esc(words.slice(0, cut).join(' '))} <mark class="hl-${PH_COLOR[(idx - 1) % PH_COLOR.length]}">${esc(words.slice(cut).join(' '))}</mark></h1></div>`;
    $('#view').innerHTML = head + (LV_VIEWS.includes(v) ? lvBar() : '') + VIEWS[v]();
    if (VIEWS[v].after) VIEWS[v].after();
  }

  // ---------------- bộ lọc dùng chung ----------------
  function filterBar(extra = '') {
    const us = visUnits();
    const owners = [...new Set(live().map(t => t.owner_id))].map(staff).filter(s => s.id).sort((a, b) => a.full_name.localeCompare(b.full_name));
    return `<div class="toolbar">
      ${us.length > 1 ? `<select data-f="unit"><option value="">Tất cả đơn vị</option>${us.map(u => opt(u.id, u.name, S.f.unit)).join('')}</select>` : ''}
      ${me.role !== 'can_bo' ? `<select data-f="owner"><option value="">Tất cả cán bộ</option>${owners.map(s => opt(s.id, s.full_name, S.f.owner)).join('')}</select>` : ''}
      <select data-f="level"><option value="">Mọi mức độ</option>${[1, 2, 3].map(l => opt(l, LEVEL[l], S.f.level)).join('')}</select>
      <select data-f="kind"><option value="">Mọi loại việc</option>${Object.entries(KIND).map(([k, v]) => opt(k, v, S.f.kind)).join('')}</select>
      <input type="text" data-f="q" placeholder="Tìm mã, tên việc, mã QĐ…" value="${esc(S.f.q)}" style="min-width:200px">
      <span class="grow"></span>${extra}</div>`;
  }
  const legend = () => `<div class="legend">${['xong', 'xong_tre', 'dang', 'sap_han', 'tre', 'chua'].map(s => `<span><i class="c-${s}"></i>${ST[s]}</span>`).join('')}</div>`;

  // =================== TỔNG QUAN ===================
  VIEWS['tong-quan'] = function () {
    const M = S.month || curMonth();
    const us = visUnits();
    let tasks = live(); if (S.dashUnit) tasks = tasks.filter(t => t.unit_id === S.dashUnit);
    const inM = tasks.filter(t => t.months.includes(M));
    const cnt = s => inM.filter(t => status(t, M) === s).length;
    const done = cnt('xong') + cnt('xong_tre');
    const td = today();
    const overdue = [], soon = [];
    tasks.forEach(t => t.months.forEach(m => {
      const s = status(t, m);
      if (s === 'tre') overdue.push([t, m]); else if (s === 'sap_han' || (s === 'dang' && (dueDate(t, m) - td) / DAY <= C.DUE_SOON_DAYS && dueDate(t, m) >= td)) soon.push([t, m]);
    }));
    overdue.sort((a, b) => dueDate(a[0], a[1]) - dueDate(b[0], b[1]));
    soon.sort((a, b) => dueDate(a[0], a[1]) - dueDate(b[0], b[1]));
    const showUnits = S.dashUnit ? us.filter(u => u.id === S.dashUnit) : us;
    const heatCell = (a, m, attrs) => {
      if (!a.length) return '<td class="h muted">–</td>';
      const d = a.filter(t => ['xong', 'xong_tre'].includes(status(t, m))).length, o = a.filter(t => status(t, m) === 'tre').length;
      const past = dueDate({ year: S.year, due_day: 31 }, m) < td, pct = Math.round(d / a.length * 100);
      const bg = o ? (o / a.length > .3 ? '#fd9aab' : '#ffd2da') : pct === 100 ? '#a6d9e5' : past ? '#ffe7a8' : '#FFFFFF';
      return `<td class="h" style="background:${bg}" ${attrs}>${a.length}<small>${pct}%${o ? ' · ' + o + ' trễ' : ''}</small></td>`;
    };
    // Hai lĩnh vực trọng tâm (luôn tính trên toàn Tổ)
    const all = liveAll().filter(t => !S.dashUnit || t.unit_id === S.dashUnit);
    const lvCards = LV_KEYS.map(k => {
      const L = LV[k], a = all.filter(t => lvOf(t) === k), am = a.filter(t => t.months.includes(M));
      const dm = am.filter(t => ['xong', 'xong_tre'].includes(status(t, M))).length;
      let ov = 0; a.forEach(t => t.months.forEach(m => { if (status(t, m) === 'tre') ov++; }));
      const people = [...new Set(a.map(t => t.owner_id))].map(staff).sort((x, y) => x.full_name.localeCompare(y.full_name));
      const pm = MONTHS.map(m => a.filter(t => t.months.includes(m)).length), mx2 = Math.max(1, ...pm);
      return `<div class="lvcard lv-${k} ${S.lv === k ? 'on' : ''}" data-act="setLv" data-lv="${k}" title="Bấm để xem riêng lĩnh vực ${esc(L.label)}">
        <div class="lvh"><span class="lvi">${L.icon}</span><div><div class="lvt">${esc(L.label)}</div><div class="small muted">${people.length} cán bộ · ${a.length} đầu việc/năm</div></div></div>
        <div class="lvs"><div><b>${am.length}</b><span>Việc tháng ${M}</span></div><div><b>${dm}/${am.length}</b><span>Hoàn thành</span></div><div><b class="${ov ? 'red' : ''}">${ov}</b><span>Lượt quá hạn</span></div></div>
        <div class="spark">${pm.map((n, i) => `<i style="height:${Math.max(4, n / mx2 * 100)}%" class="${i + 1 === M ? 'cur' : ''}" title="T${i + 1}: ${n} việc"></i>`).join('')}</div>
        <div class="sparkl"><span>T1</span><span>T6</span><span>T12</span></div>
        <div class="lvp">${people.map(s => `<span class="chip">${esc(s.full_name.split(' ').slice(-2).join(' '))}</span>`).join('')}</div></div>`;
    }).join('');
    // heat theo lĩnh vực (Toàn Tổ) hoặc theo cán bộ trong lĩnh vực đang chọn
    const heatRows = !S.lv
      ? [['', '🏫 Toàn Tổ', all]].concat(Object.keys(LV).map(k => [k, LV[k].icon + ' ' + LV[k].label, all.filter(t => lvOf(t) === k)])).filter(r => r[2].length).map(([k, label, a]) =>
        `<tr><td class="b">${label}<div class="small muted">${a.length} đầu việc</div></td>${MONTHS.map(m => heatCell(a.filter(t => t.months.includes(m)), m, `data-act="goMonth" data-m="${m}" data-lv="${k}"`)).join('')}</tr>`).join('')
      : [...new Set(tasks.map(t => t.owner_id))].map(staff).sort((x, y) => x.full_name.localeCompare(y.full_name)).map(s => { const a = tasks.filter(t => t.owner_id === s.id);
        return `<tr><td class="b">${esc(s.full_name)}<div class="small muted">${a.length} đầu việc</div></td>${MONTHS.map(m => heatCell(a.filter(t => t.months.includes(m)), m, `data-act="dpCell" data-id="${s.id}" data-m="${m}" data-lv="${S.lv}"`)).join('')}</tr>`; }).join('');
    // heat
    const heat = showUnits.map(u => {
      const ut = tasks.filter(t => t.unit_id === u.id);
      return `<tr><td class="b">${esc(u.name)}<div class="small muted">${esc(staff(u.leader_id).full_name)}</div></td>${MONTHS.map(m => {
        const a = ut.filter(t => t.months.includes(m)); if (!a.length) return '<td class="h muted">–</td>';
        const d = a.filter(t => ['xong', 'xong_tre'].includes(status(t, m))).length, o = a.filter(t => status(t, m) === 'tre').length;
        const past = dueDate({ year: S.year, due_day: 31 }, m) < td;
        const pct = Math.round(d / a.length * 100);
        const bg = o ? (o / a.length > .3 ? '#fd9aab' : '#ffd2da') : pct === 100 ? '#a6d9e5' : past ? '#ffe7a8' : '#FFFFFF';
        return `<td class="h" style="background:${bg}" data-act="goMonth" data-m="${m}" data-u="${u.id}">${a.length}<small>${pct}%${o ? ' · ' + o + ' trễ' : ''}</small></td>`;
      }).join('')}</tr>`;
    }).join('');
    // bars
    const per = MONTHS.map(m => { const a = tasks.filter(t => t.months.includes(m)); const c = {}; a.forEach(t => { const s = status(t, m); c[s] = (c[s] || 0) + 1; }); return { m, n: a.length, c }; });
    const mx = Math.max(1, ...per.map(p => p.n));
    const bars = per.map(p => `<div class="bar" style="height:${p.n / mx * 100}%" data-act="goMonth" data-m="${p.m}" title="Tháng ${p.m}: ${p.n} đầu việc">${['xong', 'xong_tre', 'dang', 'tre', 'sap_han', 'chua'].map(s => p.c[s] ? `<div class="c-${s}" style="height:${p.c[s] / p.n * 100}%"></div>` : '').join('')}</div>`).join('');
    // staff table
    const ss = scopeStaff().filter(s => !S.dashUnit || s.unit_id === S.dashUnit);
    const months = MONTHS;
    const rows = ss.map(s => {
      const mine = tasks.filter(t => t.owner_id === s.id), mm = mine.filter(t => t.months.includes(M));
      const k = kpiOf(s.id, months, tasks);
      const d = mm.filter(t => ['xong', 'xong_tre'].includes(status(t, M))).length, o = mm.filter(t => status(t, M) === 'tre').length;
      return `<tr class="clk" data-act="goOwner" data-id="${s.id}"><td data-l="Cán bộ"><b>${esc(s.full_name)}</b><div class="small muted">${esc(ROLE_LABEL[s.role])}</div></td>
        <td data-l="Đơn vị">${esc(unit(s.unit_id).code)}</td><td data-l="Số việc/năm">${mine.length}</td>
        <td data-l="Tháng ${M}">${mm.length}</td><td data-l="Hoàn thành">${d}/${mm.length}<div class="prog"><div style="width:${mm.length ? d / mm.length * 100 : 0}%"></div></div></td>
        <td data-l="Quá hạn">${o ? `<span class="chip s-tre">${o}</span>` : '0'}</td>
        <td data-l="KPI lũy kế">${k.v == null ? '–' : k.v} ${gradeHtml(k.v)}</td></tr>`;
    }).join('');
    const li = (arr, empty) => arr.length ? arr.slice(0, 8).map(([t, m]) => `<div class="it" data-act="openTask" data-id="${t.id}">
        <span class="code">${esc(t.code || '')}</span><div class="bd"><div class="tt">${esc(t.title)}</div>
        <div class="small muted">${esc(staff(t.owner_id).full_name)} · hạn ${fmt(dueDate(t, m))} (T${m})</div></div>${stChip(status(t, m))}
        ${Perm.canRemind(me, t, db) ? `<button class="btn sm" data-act="remind" data-id="${t.id}" data-m="${m}">Nhắc</button>` : ''}</div>`).join('') + (arr.length > 8 ? `<div class="small muted" style="padding-top:8px">… và ${arr.length - 8} việc khác</div>` : '')
      : `<div class="empty">${empty}</div>`;
    return `
      <div class="toolbar">
        ${us.length > 1 ? `<select id="dashUnit"><option value="">Toàn Tổ (${us.length} đơn vị)</option>${us.map(u => opt(u.id, u.name + (Perm.manages(me, u.id, db) && me.role !== 'truong_phong' ? ' ★ mảng tôi phụ trách' : ''), S.dashUnit)).join('')}</select>` : `<b>${esc((us[0] || {}).name || '')}</b>`}
        ${S.dashUnit && !Perm.manages(me, S.dashUnit, db) ? '<span class="chip">Chỉ xem – điều phối</span>' : ''}
        <select id="dashMonth">${MONTHS.map(m => opt(m, 'Tháng ' + m + '/' + S.year, M)).join('')}</select>
        <span class="grow"></span>
        ${me.role !== 'can_bo' ? `<button class="btn pri" data-act="newTask">＋ ${isLeader() ? 'Giao việc' : 'Đề xuất việc'}</button>` : ''}
      </div>
      <div class="stats">
        <div class="stat" data-act="goMonth" data-m="${M}"><div class="l">Đầu việc tháng ${M}</div><div class="v">${inM.length}</div></div>
        <div class="stat ok" data-act="goMonth" data-m="${M}"><div class="l">Đã hoàn thành</div><div class="v">${done}</div></div>
        <div class="stat run" data-act="goMonth" data-m="${M}"><div class="l">Đang thực hiện</div><div class="v">${cnt('dang')}</div></div>
        <div class="stat soon" data-act="goMonth" data-m="${M}"><div class="l">Sắp đến hạn (≤${C.DUE_SOON_DAYS} ngày)</div><div class="v">${cnt('sap_han')}</div></div>
        <div class="stat late" data-act="goMonth" data-m="${M}"><div class="l">Quá hạn (tháng ${M})</div><div class="v">${cnt('tre')}</div></div>
        <div class="stat" onclick="location.hash='#/duyet'"><div class="l">Chờ duyệt</div><div class="v">${pendingForMe().length}</div></div>
      </div>
      <div class="card"><h2>Hai lĩnh vực trọng tâm <span class="sp"></span><span class="small muted">Bấm vào thẻ để xem riêng từng lĩnh vực</span></h2><div class="lvcards">${lvCards}</div></div>
      <div class="card"><h2>Bức tranh 12 tháng ${S.lv ? '– ' + esc(LV[S.lv].label) + ' theo cán bộ' : 'theo lĩnh vực'} <span class="sp"></span><span class="small muted">Số đầu việc · % hoàn thành — bấm vào ô để xem chi tiết</span></h2>
        <div class="scroll" style="max-height:none"><table class="t heat"><thead><tr><th>${S.lv ? 'Cán bộ' : 'Lĩnh vực'}</th>${MONTHS.map(m => `<th style="text-align:center">T${m}</th>`).join('')}</tr></thead><tbody>${heatRows || `<tr><td colspan="13" class="empty">Chưa có dữ liệu</td></tr>`}</tbody></table></div>
      </div>
      <div class="grid g2">
        <div class="card"><h2>Mật độ & tình trạng đầu việc theo tháng</h2>
          <div class="barnum">${per.map(p => `<div>${p.n || ''}</div>`).join('')}</div>
          <div class="bars">${bars}</div><div class="barlbl">${MONTHS.map(m => `<div>T${m}</div>`).join('')}</div>${legend()}</div>
        <div class="card"><h2>⚠️ Quá hạn <span class="chip s-tre">${overdue.length}</span></h2><div class="list">${li(overdue, 'Không có việc quá hạn 🎉')}</div></div>
      </div>
      <div class="grid g2">
        <div class="card"><h2>⏰ Sắp đến hạn <span class="chip s-sap_han">${soon.length}</span></h2><div class="list">${li(soon, 'Không có việc sắp đến hạn')}</div></div>
        <div class="card"><h2>Ghi chú điều hành</h2><div class="note">
          • Ô màu <b style="color:#e8455f">đỏ/cam</b>: tháng có việc quá hạn. Ô <b style="color:#209fbd">xanh</b>: hoàn thành 100%.<br>
          • Bấm <b>Nhắc</b> để gửi lời nhắc tới cán bộ chủ trì (hiện ở mục 🔔 của cán bộ).<br>
          • Điểm KPI lũy kế chỉ tính các tháng đã đến hạn hoặc đã hoàn thành. Xem <a href="#/huong-dan">Quy tắc tính điểm</a>.<br>
          • Ngày tham chiếu: <b>${fmt(today())}</b>${db.settings && db.settings.fakeToday ? ' (ngày giả lập – chế độ demo)' : ''}.</div></div>
      </div>
      <div class="card"><h2>Tiến độ theo cán bộ – tháng ${M}${S.lv ? ' · ' + esc(LV[S.lv].label) : ''}</h2>
        <table class="t resp"><thead><tr><th>Cán bộ</th><th>Đơn vị</th><th>Số việc/năm</th><th>Việc tháng ${M}</th><th>Hoàn thành</th><th>Quá hạn</th><th>KPI lũy kế</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="7" class="empty">Chưa có cán bộ</td></tr>'}</tbody></table></div>`;
  };
  VIEWS['tong-quan'].after = () => {
    const du = $('#dashUnit'); if (du) du.onchange = e => { S.dashUnit = e.target.value; route(); };
    $('#dashMonth').onchange = e => { S.month = +e.target.value; route(); };
  };

  // =================== ĐIỀU PHỐI NHÂN SỰ ===================
  VIEWS['dieu-phoi'] = function () {
    const cm = curMonth(); const all = liveAll();
    const load = n => n === 0 ? '#FFFFFF' : n <= 2 ? '#e3f3f7' : n <= 4 ? '#a6d9e5' : n <= 6 ? '#ffe7a8' : '#fd9aab';
    const groups = S.lv ? [S.lv] : ['', ...LV_KEYS];
    const rows = groups.map(g => {
      const gt = g ? all.filter(t => lvOf(t) === g) : all;
      const ss = [...new Set(gt.map(t => t.owner_id))].map(staff).filter(s => s.id).sort((a, b) => a.full_name.localeCompare(b.full_name));
      const per = MONTHS.map(m => gt.filter(t => t.months.includes(m)).length);
      const head = `<tr class="grp lvg ${g ? 'lv-' + g : ''}"><td class="sticky1">${g ? LV[g].icon + ' Lĩnh vực ' + esc(LV[g].label) : '🏫 Toàn Tổ – tổng hợp'} <span class="small" style="font-weight:400">· ${ss.length} cán bộ · ${gt.length} đầu việc</span></td><td style="text-align:center">${gt.length}</td>${per.map((n, i) => `<td class="m ${i + 1 === cm ? 'cur' : ''}" style="text-align:center">${n || ''}</td>`).join('')}<td></td><td></td></tr>`;
      if (!ss.length) return head + `<tr><td colspan="16" class="muted small">Chưa có đầu việc</td></tr>`;
      return head + ss.map(s => {
        const ts = gt.filter(t => t.owner_id === s.id);
        const w = ts.reduce((a, t) => a + (+t.kpi_weight || 0), 0);
        const k = kpiOf(s.id, MONTHS, ts);
        const cells = MONTHS.map(m => { const a = ts.filter(t => t.months.includes(m)); const o = a.filter(t => status(t, m) === 'tre').length;
          return `<td class="m ${m === cm ? 'cur' : ''}" style="text-align:center;background:${load(a.length)};cursor:${a.length ? 'pointer' : 'default'}" ${a.length ? `data-act="dpCell" data-id="${s.id}" data-m="${m}" data-lv="${g}"` : ''} title="${esc(s.full_name)} – T${m}: ${a.length} việc${o ? ', ' + o + ' quá hạn' : ''}">${a.length || ''}${o ? `<sup class="ov"> ${o}</sup>` : ''}</td>`; }).join('');
        const wTxt = g ? w + '%' : (w === 100 ? '100%' : `<span class="chip s-tre">${w}%</span>`);
        return `<tr><td class="sticky1"><b>${esc(s.full_name)}</b><div class="small muted">${esc(ROLE_LABEL[s.role])}</div></td>
          <td style="text-align:center">${ts.length}</td>${cells}
          <td style="text-align:center">${wTxt}</td><td class="nowrap">${k.v == null ? '–' : k.v} ${k.v == null ? '' : gradeHtml(k.v)}</td></tr>`;
      }).join('');
    }).join('');
    return `<div class="toolbar"><span class="small muted">Xem toàn bộ công việc của Tổ, hoặc bấm chọn từng lĩnh vực ở thanh phía trên.</span>
        <span class="grow"></span><div class="legend"><span><i style="background:#FFFFFF"></i>0 việc</span><span><i style="background:#e3f3f7"></i>1–2</span><span><i style="background:#a6d9e5"></i>3–4</span><span><i style="background:#ffe7a8"></i>5–6</span><span><i style="background:#fd9aab"></i>≥7 việc/tháng</span><span><sup class="ov">n</sup> số việc quá hạn</span></div>
        <button class="btn pri" data-act="newTask">＋ Giao việc</button></div>
      <div class="card"><h2>Phân công nhiệm vụ theo cán bộ × tháng – năm ${S.year}</h2>
      <div class="scroll"><table class="t plan"><thead><tr><th class="sticky1">Cán bộ</th><th>Việc/năm</th>${MONTHS.map(m => `<th class="m ${m === cm ? 'cur' : ''}">T${m}</th>`).join('')}<th>Tỷ trọng</th><th>KPI lũy kế</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="small muted">Bấm vào ô để xem danh sách việc của cán bộ trong tháng. Ở nhóm từng lĩnh vực, cột Tỷ trọng là phần tỷ trọng KPI của cán bộ thuộc lĩnh vực đó; ở nhóm Toàn Tổ, tổng tỷ trọng mỗi cán bộ phải bằng 100%. Đầu việc "Điều hành chung" (điều hành Tổ, kiểm soát văn bản, hội đồng…) chỉ tính ở nhóm Toàn Tổ.</p></div>`;
  };
  function dpCell(id, m, lv) {
    const ts = liveAll().filter(t => t.owner_id === id && t.months.includes(m) && (!lv || lvOf(t) === lv));
    modal(`${esc(staff(id).full_name)} – tháng ${m}/${S.year}${lv ? ' · ' + esc(LV[lv].label) : ''}`, `<div class="list">${ts.map(t => `<div class="it" data-act="openTask" data-id="${t.id}" data-m="${m}"><span class="code">${esc(t.code || '')}</span><div class="bd"><div class="tt">${esc(t.title)}</div><div class="small muted">${lvChip(t)} · hạn ${fmt(dueDate(t, m))} · tỷ trọng ${t.kpi_weight || 0}%</div></div>${stChip(status(t, m))}</div>`).join('')}</div>`);
  }


  // =================== KẾ HOẠCH 12 THÁNG ===================
  VIEWS['ke-hoach'] = function () {
    const list = sortTasks(applyF(live()));
    const cm = curMonth(); let lastU = null, lastO = null;
    const rows = list.map(t => {
      let g = '';
      if (t.unit_id !== lastU) { g += `<tr class="grp"><td colspan="16">${esc(unit(t.unit_id).name)}</td></tr>`; lastU = t.unit_id; lastO = null; }
      if (t.owner_id !== lastO && me.role !== 'can_bo') { const s = staff(t.owner_id); const w = list.filter(x => x.owner_id === t.owner_id && x.kind === 'dinh_ky').reduce((a, x) => a + (+x.kpi_weight || 0), 0); g += `<tr><td colspan="16" class="small" style="background:#f2f9fb"><b>${esc(s.full_name)}</b> <span class="muted">· ${list.filter(x => x.owner_id === t.owner_id).length} việc · tổng tỷ trọng định kỳ ${w}%</span></td></tr>`; lastO = t.owner_id; }
      return g + `<tr><td class="sticky1" style="min-width:220px;max-width:340px"><span class="code">${esc(t.code || '')}</span> <a href="javascript:void 0" data-act="openTask" data-id="${t.id}">${esc(t.title)}</a>
        <div class="small muted">${lvChip(t)} ${chip('lv' + t.level, 'M' + t.level)} ${t.kind !== 'dinh_ky' ? chip('k-' + t.kind, KIND[t.kind]) : ''} ${+t.kpi_weight ? t.kpi_weight + '%' : ''}</div></td>
        <td class="small">${esc(staff(t.owner_id).full_name)}</td>
        ${MONTHS.map(m => t.months.includes(m) ? `<td class="m ${m === cm ? 'cur' : ''}" title="T${m}: ${ST[status(t, m)]} – hạn ${fmt(dueDate(t, m))}" data-act="cell" data-id="${t.id}" data-m="${m}" style="cursor:pointer"><span class="c-${status(t, m)}"></span></td>` : `<td class="m ${m === cm ? 'cur' : ''}"></td>`).join('')}
        <td class="small nowrap">${esc((t.qd_codes || []).slice(0, 2).join(', '))}</td></tr>`;
    }).join('');
    const tot = MONTHS.map(m => list.filter(t => t.months.includes(m)).length);
    return filterBar(`<button class="btn" data-act="csvPlan">⬇ Xuất CSV</button>${me.role !== 'can_bo' ? `<button class="btn pri" data-act="newTask">＋ ${isLeader() ? 'Giao việc' : 'Đề xuất'}</button>` : ''}`) +
      `<div class="card"><h2>Kế hoạch năm ${S.year}${S.lv ? ' · ' + esc(LV[S.lv].label) : ''} – ${list.length} đầu việc <span class="sp"></span>${legend()}</h2>
      <div class="scroll"><table class="t plan"><thead><tr><th class="sticky1">Đầu công việc</th><th>Chủ trì</th>${MONTHS.map(m => `<th class="m ${m === cm ? 'cur' : ''}">T${m}</th>`).join('')}<th>Mã QĐ</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="16" class="empty">Không có đầu việc phù hợp bộ lọc</td></tr>'}
      <tr class="grp"><td class="sticky1">Tổng số đầu việc</td><td></td>${tot.map(n => `<td class="m">${n}</td>`).join('')}<td></td></tr></tbody></table></div>
      <p class="small muted">Bấm vào ô tháng để cập nhật tiến độ (cán bộ chủ trì) hoặc xem chi tiết.</p></div>`;
  };

  // =================== THEO THÁNG / TUẦN ===================
  function weeksOf(y, m) {
    const first = new Date(y, m - 1, 1), last = new Date(y, m - 1, daysIn(y, m)); const out = [];
    let s = new Date(first); s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
    while (s <= last) { const e = new Date(s); e.setDate(e.getDate() + 6); out.push([new Date(Math.max(s, first)), new Date(Math.min(e, last))]); s = new Date(e); s.setDate(s.getDate() + 1); }
    return out;
  }
  VIEWS['thang-tuan'] = function () {
    const M = S.month || curMonth(); const W = weeksOf(S.year, M);
    if (S.week > W.length) S.week = 0;
    let list = sortTasks(applyF(live()).filter(t => t.months.includes(M)));
    if (S.week) { const [a, b] = W[S.week - 1]; list = list.filter(t => { const d = dueDate(t, M); return d >= a && d <= b; }); }
    const c = {}; list.forEach(t => { const s = status(t, M); c[s] = (c[s] || 0) + 1; });
    let lastU = null;
    const rows = list.map(t => {
      const s = status(t, M), r = rec(t, M);
      let g = ''; if (t.unit_id !== lastU) { g = `<tr class="grp"><td colspan="6">${esc(unit(t.unit_id).name)}</td></tr>`; lastU = t.unit_id; }
      return g + `<tr class="clk" data-act="openTask" data-id="${t.id}" data-m="${M}">
        <td data-l="Đầu việc"><span class="code">${esc(t.code || '')}</span> ${esc(t.title)} ${t.kind !== 'dinh_ky' ? chip('k-' + t.kind, KIND[t.kind]) : ''}</td>
        <td data-l="Chủ trì">${esc(staff(t.owner_id).full_name)}</td><td data-l="Hạn" class="nowrap">${fmt(dueDate(t, M))}</td>
        <td data-l="Trạng thái">${stChip(s)}</td><td data-l="Tiến độ">${r ? r.percent + '%' : '0%'}<div class="prog"><div style="width:${r ? r.percent : 0}%"></div></div></td>
        <td data-l="">${Perm.canUpdateProgress(me, t, db) ? `<button class="btn sm" data-act="prog" data-id="${t.id}" data-m="${M}">Cập nhật</button>` : ''}
          ${Perm.canRemind(me, t, db) && !['xong', 'xong_tre'].includes(s) ? `<button class="btn sm" data-act="remind" data-id="${t.id}" data-m="${M}">Nhắc</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="toolbar"><button class="btn" data-act="mPrev">‹</button><select id="mSel">${MONTHS.map(m => opt(m, `Tháng ${m}/${S.year}`, M)).join('')}</select><button class="btn" data-act="mNext">›</button></div>
      <div class="tabs">${['Cả tháng'].concat(W.map((w, i) => `Tuần ${i + 1} (${fmt(w[0]).slice(0, 5)}–${fmt(w[1]).slice(0, 5)})`)).map((l, i) => `<button class="${S.week === i ? 'on' : ''}" data-act="week" data-w="${i}">${l}</button>`).join('')}</div>
      ${filterBar()}
      <div class="card"><h2>${S.week ? `Việc có hạn trong tuần ${S.week}` : `Việc trong tháng ${M}`} – ${list.length} đầu việc <span class="sp"></span>
        ${Object.keys(ST).filter(s => c[s]).map(s => chip('s-' + s, ST[s] + ': ' + c[s])).join(' ')}</h2>
        <table class="t resp"><thead><tr><th>Đầu việc</th><th>Chủ trì</th><th>Hạn</th><th>Trạng thái</th><th>Tiến độ</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty">Không có đầu việc</td></tr>'}</tbody></table></div>`;
  };
  VIEWS['thang-tuan'].after = () => { $('#mSel').onchange = e => { S.month = +e.target.value; S.week = 0; route(); }; };

  // =================== VIỆC CỦA TÔI ===================
  VIEWS['cua-toi'] = function () {
    const M = curMonth();
    const mine = db.tasks.filter(t => t.year === S.year && t.owner_id === me.id);
    const ok = mine.filter(t => t.approval === 'da_duyet');
    const now = ok.filter(t => t.months.includes(M));
    const over = []; ok.forEach(t => t.months.forEach(m => { if (m !== M && status(t, m) === 'tre') over.push([t, m]); }));
    const props = db.tasks.filter(t => t.year === S.year && t.created_by === me.id && t.approval !== 'da_duyet');
    const myCh = (db.changes || []).filter(c => c.created_by === me.id || c.owner_id === me.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const myChPend = myCh.filter(c => ['cho_tt', 'cho_ptp'].includes(c.status));
    const k = kpiOf(me.id, MONTHS);
    const item = (t, m) => { const s = status(t, m), r = rec(t, m); return `<div class="it" data-act="openTask" data-id="${t.id}" data-m="${m}">
      <span class="code">${esc(t.code || '')}</span><div class="bd"><div class="tt">${esc(t.title)}</div>
      <div class="small muted">Tháng ${m} · hạn ${fmt(dueDate(t, m))} · ${r ? r.percent : 0}% ${r && r.evidence_url ? '· có minh chứng' : ''}</div></div>
      ${stChip(s)}<button class="btn sm pri" data-act="prog" data-id="${t.id}" data-m="${m}">Cập nhật</button></div>`; };
    return `<div class="toolbar"><span class="b">${esc(me.full_name)}</span><span class="muted">· ${esc(unit(me.unit_id).name)}</span><span class="grow"></span>
        ${KK ? `<button class="btn" data-act="kkNew">📝 Kê khai việc đã làm ${esc(KK.label)}</button>` : ''}<button class="btn pri" data-act="newTask" data-self="1">＋ ${isLeader() ? 'Thêm việc' : 'Đề xuất thêm việc'}</button></div>
      <div class="stats">
        <div class="stat"><div class="l">Việc trong năm</div><div class="v">${ok.length}</div></div>
        <div class="stat"><div class="l">Việc tháng ${M}</div><div class="v">${now.length}</div></div>
        <div class="stat ok"><div class="l">Đã xong tháng ${M}</div><div class="v">${now.filter(t => ['xong', 'xong_tre'].includes(status(t, M))).length}</div></div>
        <div class="stat late"><div class="l">Quá hạn (các tháng)</div><div class="v">${over.length + now.filter(t => status(t, M) === 'tre').length}</div></div>
        <div class="stat"><div class="l">Đề xuất chờ duyệt</div><div class="v">${props.filter(t => t.approval === 'cho_duyet').length + myChPend.length}</div></div>
        <div class="stat" onclick="location.hash='#/kpi'"><div class="l">KPI lũy kế</div><div class="v">${k.v == null ? '–' : k.v}</div>${gradeHtml(k.v)}</div>
      </div>
      <div class="grid g2">
        <div class="card"><h2>Việc tháng ${M}/${S.year}</h2><div class="list">${now.map(t => item(t, M)).join('') || '<div class="empty">Không có việc trong tháng</div>'}</div></div>
        <div class="card"><h2>⚠️ Việc quá hạn các tháng trước</h2><div class="list">${over.map(([t, m]) => item(t, m)).join('') || '<div class="empty">Không có việc quá hạn 🎉</div>'}</div></div>
      </div>
      ${kkCard()}
      <div class="card"><h2>Đề xuất điều chỉnh kế hoạch của tôi <span class="sp"></span><span class="small muted">Thêm · điều chỉnh · bớt việc → Tổ trưởng → Lãnh đạo duyệt</span></h2>
        <div class="list">${myCh.slice(0, 30).map(c => chCard(c, c.created_by === me.id && ['cho_tt', 'cho_ptp'].includes(c.status) ? `<button class="btn sm" data-act="chCancel" data-id="${c.id}">Rút đề xuất</button>` : '')).join('') || '<div class="empty">Chưa có đề xuất. Mở một đầu việc bên dưới để đề xuất điều chỉnh hoặc bớt, hoặc bấm “＋ Đề xuất thêm việc”.</div>'}</div></div>
      ${props.length ? `<div class="card"><h2>Đề xuất việc (theo cách cũ)</h2>${props.length ? `<table class="t resp"><thead><tr><th>Việc</th><th>Đơn vị</th><th>Trạng thái</th><th>Ghi chú duyệt</th></tr></thead><tbody>${props.map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Việc">${esc(t.title)}</td><td data-l="Đơn vị">${esc(unit(t.unit_id).code)}</td><td data-l="Trạng thái">${chip('a-' + t.approval, APPR[t.approval])}</td><td data-l="Ghi chú">${esc(t.approval_note || '')}</td></tr>`).join('')}</tbody></table>` : ''}</div>` : ''}
      <div class="card"><h2>Toàn bộ việc được giao năm ${S.year} <span class="sp"></span><span class="small muted">Bấm vào đầu việc để đề xuất điều chỉnh / bớt</span></h2>
        <table class="t resp"><thead><tr><th>Mã</th><th>Đầu việc</th><th>Các tháng</th><th>Tỷ trọng</th><th>Mã QĐ 3269</th></tr></thead>
        <tbody>${sortTasks(ok).map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Mã" class="code">${esc(t.code || '')}</td><td data-l="Đầu việc">${esc(t.title)}${pendingChangeOf(t.id) ? ' ' + chip('s-sap_han', 'Đang chờ duyệt điều chỉnh') : ''}</td><td data-l="Tháng">${t.months.length === 12 ? 'Cả năm' : t.months.map(m => 'T' + m).join(', ')}</td><td data-l="Tỷ trọng">${t.kpi_weight || 0}%</td><td data-l="QĐ">${esc((t.qd_codes || []).join(', '))}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Chưa có việc</td></tr>'}</tbody></table></div>`;
  };

  // =================== GIAO VIỆC & DUYỆT ===================
  VIEWS['duyet'] = function () {
    const pend = pendingForMe();
    const mineUnits = Perm.managedUnits(me, db);
    const proposals = db.tasks.filter(t => t.year === S.year && ['cho_duyet', 'tu_choi'].includes(t.approval) && !Perm.canApprove(me, t, db) && (t.created_by === me.id || Perm.seesUnit(me, t.unit_id, db)));
    const weights = mineUnits.length ? db.staff.filter(s => s.active && mineUnits.some(u => u.id === s.unit_id)).map(s => {
      const w = live().filter(t => t.owner_id === s.id && t.kind === 'dinh_ky').reduce((a, t) => a + (+t.kpi_weight || 0), 0);
      const n = live().filter(t => t.owner_id === s.id).length;
      return `<tr><td data-l="Cán bộ">${esc(s.full_name)}</td><td data-l="Đơn vị">${esc(unit(s.unit_id).code)}</td><td data-l="Số việc">${n}</td><td data-l="Tổng tỷ trọng định kỳ">${w === 100 ? `<span class="chip s-xong">${w}%</span>` : `<span class="chip s-tre">${w}%</span>`}</td></tr>`;
    }).join('') : '';
    const pRow = t => `<div class="it"><div class="bd" data-act="openTask" data-id="${t.id}"><div class="tt">${chip('k-' + t.kind, KIND[t.kind])} ${esc(t.title)}</div>
        <div class="small muted">${esc(unit(t.unit_id).name)} · Chủ trì: ${esc(staff(t.owner_id).full_name)} · Người đề xuất: ${esc(staff(t.created_by).full_name)} · ${t.months.map(m => 'T' + m).join(', ')} · Mã QĐ: ${esc((t.qd_codes || []).join(', ') || '—')}</div>
        ${t.description ? `<div class="small" style="margin-top:4px">${esc(t.description).slice(0, 220)}</div>` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ok" data-act="approve" data-id="${t.id}">Duyệt</button><button class="btn sm" data-act="editTask" data-id="${t.id}">Sửa</button><button class="btn sm danger" data-act="reject" data-id="${t.id}">Từ chối</button></div></div>`;
    const chMine = changesForMe().sort((a, b) => a.created_at.localeCompare(b.created_at));
    const chWatch = (db.changes || []).filter(c => !Perm.canReviewChange(me, c, db) && (c.year === S.year || !c.year)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
    return `<div class="toolbar"><span class="grow"></span><button class="btn pri" data-act="newTask">＋ ${isLeader() ? 'Giao việc mới' : 'Đề xuất giao việc'}</button></div>
      <div class="card"><h2>Đề xuất điều chỉnh kế hoạch chờ tôi duyệt <span class="chip a-cho_duyet">${chMine.length}</span><span class="sp"></span><span class="small muted">${me.role === 'to_truong' ? 'Cấp 1: Tổ trưởng duyệt rồi chuyển Lãnh đạo' : 'Cấp 2: Lãnh đạo duyệt – kế hoạch cập nhật ngay'}</span></h2>
        <div class="list">${chMine.map(c => chCard(c, `<button class="btn sm ok" data-act="chOk" data-id="${c.id}">Duyệt</button><button class="btn sm danger" data-act="chNo" data-id="${c.id}">Không duyệt</button>`)).join('') || '<div class="empty">Không có đề xuất chờ duyệt</div>'}</div></div>
      ${isLeader() ? (!pend.length ? '' : `<div class="card"><h2>Việc đề xuất (cách cũ) chờ tôi duyệt <span class="chip a-cho_duyet">${pend.length}</span></h2><div class="list">${pend.map(pRow).join('')}</div></div>`) : `<div class="note" style="margin-bottom:16px">Tổ trưởng duyệt cấp 1 các đề xuất thêm / điều chỉnh / bớt việc của cán bộ trong Tổ, rồi chuyển Lãnh đạo phụ trách duyệt. Tổ trưởng cũng có thể đề xuất giao việc, theo dõi tiến độ và nhắc việc cho cán bộ trong Tổ.</div>`}
      ${!proposals.length ? '' : `<div class="card"><h2>Việc đề xuất (cách cũ) đang theo dõi</h2>${proposals.length ? `<table class="t resp"><thead><tr><th>Việc</th><th>Chủ trì</th><th>Người đề xuất</th><th>Trạng thái</th><th>Ghi chú</th></tr></thead><tbody>${proposals.map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Việc">${esc(t.title)}</td><td data-l="Chủ trì">${esc(staff(t.owner_id).full_name)}</td><td data-l="Đề xuất">${esc(staff(t.created_by).full_name)}</td><td data-l="Trạng thái">${chip('a-' + t.approval, APPR[t.approval])}</td><td data-l="Ghi chú">${esc(t.approval_note || '')}</td></tr>`).join('')}</tbody></table>` : ''}</div>`}
      ${chWatch.length ? `<div class="card"><h2>Đề xuất điều chỉnh đang theo dõi</h2><div class="list">${chWatch.map(c => chCard(c)).join('')}</div></div>` : ''}
      ${weights ? `<div class="card"><h2>Kiểm tra tổng tỷ trọng KPI định kỳ (chuẩn 100%)</h2><table class="t resp"><thead><tr><th>Cán bộ</th><th>Đơn vị</th><th>Số việc</th><th>Tổng tỷ trọng định kỳ</th></tr></thead><tbody>${weights}</tbody></table></div>` : ''}`;
  };

  // =================== KPI ===================
  VIEWS['kpi'] = function () {
    const ms = periodMonths(S.kpi);
    const ss = scopeStaff();
    const data = ss.map(s => ({ s, k: kpiOf(s.id, ms) })).sort((a, b) => (b.k.v ?? -1) - (a.k.v ?? -1));
    const dist = {}; data.forEach(d => { const g = grade(d.k.v); if (g) dist[g.short] = (dist[g.short] || 0) + 1; });
    return `<div class="toolbar"><select id="kpiP">${PERIODS.map(([v, l]) => opt(v, l + ' ' + S.year, S.kpi)).join('')}</select><span class="grow"></span>
        ${C.GRADES.map(g => `<span class="grade ${g.cls}">${g.short}: ${dist[g.short] || 0}</span>`).join(' ')}
        <button class="btn" data-act="csvKpi">⬇ Xuất CSV</button></div>
      <div class="card"><h2>Bảng điểm KPI – ${esc(PERIODS.find(p => p[0] === S.kpi)[1])} ${S.year}</h2>
        <table class="t resp"><thead><tr><th>#</th><th>Cán bộ</th><th>Đơn vị</th><th>Lượt việc đã đánh giá</th><th>Đúng hạn</th><th>Trễ</th><th>Quá hạn chưa xong</th><th>Điểm KPI</th><th>Xếp loại</th></tr></thead>
        <tbody>${data.map((d, i) => `<tr class="clk" data-act="kpiDetail" data-id="${d.s.id}"><td data-l="#">${i + 1}</td><td data-l="Cán bộ"><b>${esc(d.s.full_name)}</b></td><td data-l="Đơn vị">${esc(unit(d.s.unit_id).code)}</td>
          <td data-l="Lượt đánh giá">${d.k.n}</td><td data-l="Đúng hạn">${d.k.ok}</td><td data-l="Trễ">${d.k.late}</td><td data-l="Quá hạn">${d.k.over}</td>
          <td data-l="Điểm"><b>${d.k.v == null ? '–' : d.k.v}</b></td><td data-l="Xếp loại">${gradeHtml(d.k.v)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">Không có dữ liệu</td></tr>'}</tbody></table>
        <p class="small muted">Bấm vào một dòng để xem điểm chi tiết từng đầu việc. Quy tắc: xem mục <a href="#/huong-dan">Hướng dẫn & quy tắc</a>.</p></div>`;
  };
  VIEWS['kpi'].after = () => { $('#kpiP').onchange = e => { S.kpi = e.target.value; route(); }; };
  function kpiDetail(id) {
    const ms = periodMonths(S.kpi), s = staff(id);
    const rows = sortTasks(live().filter(t => t.owner_id === id)).flatMap(t => t.months.filter(m => ms.includes(m)).map(m => {
      const sc = score(t, m), r = rec(t, m);
      return `<tr class="clk" data-act="openTask" data-id="${t.id}" data-m="${m}"><td data-l="Việc"><span class="code">${esc(t.code || '')}</span> ${esc(t.title)}</td><td data-l="Tháng">T${m}</td><td data-l="Tỷ trọng">${t.kpi_weight || 0}%</td>
        <td data-l="Trạng thái">${stChip(status(t, m))}</td><td data-l="Điểm">${sc == null ? '<span class="muted">chưa tính</span>' : sc}${r && r.leader_score != null ? ' <span class="small muted">(LĐ chấm)</span>' : ''}</td></tr>`;
    })).join('');
    const k = kpiOf(id, ms);
    modal(`KPI chi tiết – ${esc(s.full_name)}`, `<p>Điểm: <b>${k.v == null ? '–' : k.v}</b> ${gradeHtml(k.v)} · ${esc(PERIODS.find(p => p[0] === S.kpi)[1])} ${S.year}</p>
      <div class="scroll"><table class="t resp"><thead><tr><th>Đầu việc</th><th>Tháng</th><th>Tỷ trọng</th><th>Trạng thái</th><th>Điểm</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Không có</td></tr>'}</tbody></table></div>`);
  }

  // =================== QĐ 3269 ===================
  VIEWS['qd'] = function () {
    const vu = new Set(visUnits().map(u => u.id));
    let ds = db.duties.filter(d => me.role === 'truong_phong' || !d.unit_id || vu.has(d.unit_id) || d.unit_id === me.unit_id);
    const cover = d => live().filter(t => (t.qd_codes || []).includes(d.code));
    const ks = [...new Set(ds.map(d => d.khoan))];
    const summary = ks.map(k => { const a = ds.filter(d => d.khoan === k); const c = a.filter(d => cover(d).length).length;
      return `<tr class="clk" data-act="qdK" data-k="${k}"><td data-l="Khoản"><b>Khoản ${k}</b> – ${esc(a[0].khoan_name)}</td><td data-l="Đơn vị">${esc(a[0].unit_id ? unit(a[0].unit_id).code : 'Chung')}</td><td data-l="Số điểm">${a.length}</td><td data-l="Đã có việc">${c}</td><td data-l="Độ phủ">${Math.round(c / a.length * 100)}%<div class="prog"><div style="width:${c / a.length * 100}%"></div></div></td></tr>`; }).join('');
    if (S.qdK) ds = ds.filter(d => String(d.khoan) === S.qdK);
    if (S.qdGap) ds = ds.filter(d => !cover(d).length);
    const tp = me.role === 'truong_phong';
    const rows = ds.map(d => { const c = cover(d); return `<tr><td data-l="Mã" class="code nowrap">${esc(d.code)}</td><td data-l="Nhiệm vụ">${esc(d.content)}${d.note ? `<div class="small muted">${esc(d.note)}</div>` : ''}</td>
      <td data-l="Đơn vị">${tp ? `<select data-act-change="dutyUnit" data-code="${esc(d.code)}"><option value="">Chung</option>${db.units.map(u => opt(u.id, u.code, d.unit_id)).join('')}</select>` : esc(d.unit_id ? unit(d.unit_id).code : 'Chung')}</td>
      <td data-l="Đầu việc đáp ứng">${c.map(t => `<a href="javascript:void 0" class="chip" data-act="openTask" data-id="${t.id}" title="${esc(t.title)}">${esc(t.code || 'Việc')} · ${esc(staff(t.owner_id).full_name.split(' ').pop())}</a>`).join(' ') || ''}</td>
      <td data-l="Tình trạng">${c.length ? chip('s-xong', 'Đã giao') : chip('s-tre', 'Chưa giao')}</td></tr>`; }).join('');
    return `<div class="card"><h2>Độ phủ nhiệm vụ Điều 10 – QĐ 3269/QĐ-ĐHSP theo khoản</h2>
      <table class="t resp"><thead><tr><th>Khoản</th><th>Đơn vị chủ trì</th><th>Số điểm</th><th>Đã có việc</th><th>Độ phủ</th></tr></thead><tbody>${summary}</tbody></table></div>
      <div class="toolbar"><select id="qdK"><option value="">Tất cả khoản</option>${ks.map(k => opt(k, 'Khoản ' + k, S.qdK)).join('')}</select>
      <label class="small"><input type="checkbox" id="qdGap" ${S.qdGap ? 'checked' : ''}> Chỉ hiện nhiệm vụ chưa giao</label></div>
      <div class="card"><h2>Ma trận nhiệm vụ → đầu công việc (${ds.length})</h2><table class="t resp"><thead><tr><th>Mã</th><th>Nhiệm vụ (tóm tắt)</th><th>Đơn vị</th><th>Đầu việc đáp ứng</th><th>Tình trạng</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Không có</td></tr>'}</tbody></table>
      <p class="small muted">Mã 10.K.x = Điều 10, khoản K, điểm x. Đầu việc được gắn mã QĐ trong mục "Mã nhiệm vụ QĐ 3269" khi giao việc.</p></div>`;
  };
  VIEWS['qd'].after = () => { $('#qdK').onchange = e => { S.qdK = e.target.value; route(); }; $('#qdGap').onchange = e => { S.qdGap = e.target.checked; route(); }; };

  // =================== NHẮC VIỆC ===================
  VIEWS['nhac'] = function () {
    const to = db.reminders.filter(r => r.to_id === me.id).sort((a, b) => (a.is_read - b.is_read) || b.created_at.localeCompare(a.created_at));
    const from = db.reminders.filter(r => r.from_id === me.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const tk = id => db.tasks.find(t => t.id === id) || { title: '(việc đã xóa)' };
    const row = (r, sent) => `<div class="it" ${r.change_id ? 'data-act="goDuyet"' : r.task_id ? `data-act="openTask" data-id="${r.task_id}"` : ''}><div class="av">${initials(staff(sent ? r.to_id : r.from_id).full_name)}</div>
      <div class="bd"><div class="tt">${sent ? 'Gửi ' : 'Từ '}${esc(staff(sent ? r.to_id : r.from_id).full_name)} · <span class="small muted">${new Date(r.created_at).toLocaleString('vi-VN')}</span></div>
      <div>${esc(r.message)}</div>${r.task_id && !r.change_id ? `<div class="small muted">Việc: ${esc(tk(r.task_id).code || '')} ${esc(tk(r.task_id).title)}</div>` : r.change_id ? '<div class="small muted">Đề xuất điều chỉnh kế hoạch – bấm để xem</div>' : ''}</div>
      ${!sent && !r.is_read ? `<button class="btn sm" data-act="read" data-id="${r.id}">Đã xem</button>` : (sent ? (r.is_read ? chip('s-xong', 'Đã xem') : chip('s-chua', 'Chưa xem')) : '')}</div>`;
    return `<div class="grid g2"><div class="card"><h2>Nhắc việc gửi tới tôi</h2><div class="list">${to.map(r => row(r, false)).join('') || '<div class="empty">Chưa có nhắc việc</div>'}</div></div>
      <div class="card"><h2>Tôi đã nhắc</h2><div class="list">${from.map(r => row(r, true)).join('') || '<div class="empty">Chưa gửi nhắc việc</div>'}</div></div></div>`;
  };

  // =================== CÁN BỘ & ĐƠN VỊ ===================
  VIEWS['can-bo'] = function () {
    const pending = db.staff.filter(s => s.role === 'cho_kich_hoat');
    const st = [...db.staff].filter(s => s.role !== 'cho_kich_hoat').sort((a, b) => unit(a.unit_id).name.localeCompare(unit(b.unit_id).name) || a.full_name.localeCompare(b.full_name));
    const years = [...new Set(db.tasks.map(t => t.year))].sort();
    return `${pending.length ? `<div class="card"><h2>Tài khoản chờ kích hoạt <span class="badge">${pending.length}</span></h2><div class="list">${pending.map(s => `<div class="it"><div class="bd"><div class="tt">${esc(s.full_name)}</div><div class="small muted">${esc(s.email || '')}</div></div><button class="btn sm pri" data-act="editStaff" data-id="${s.id}">Phân quyền</button></div>`).join('')}</div></div>` : ''}
      <div class="card"><h2>Danh sách cán bộ (${st.length}) <span class="sp"></span><button class="btn pri sm" data-act="editStaff">＋ Thêm cán bộ</button></h2>
      <table class="t resp"><thead><tr><th>Họ và tên</th><th>Chức danh</th><th>Vai trò</th><th>Đơn vị</th><th>${store.mode === 'local' ? 'Tên đăng nhập' : 'Email đăng nhập'}</th><th>Tài khoản</th><th></th></tr></thead>
      <tbody>${st.map(s => `<tr><td data-l="Họ tên"><b>${esc(s.full_name)}</b>${s.active ? '' : ' <span class="chip">Ngừng</span>'}</td><td data-l="Chức danh">${esc(s.title || '')}</td><td data-l="Vai trò">${esc(ROLE_LABEL[s.role])}</td>
        <td data-l="Đơn vị">${esc(s.unit_id ? unit(s.unit_id).code : '—')}</td><td data-l="${store.mode === 'local' ? 'Đăng nhập' : 'Email'}">${store.mode === 'local' ? `<span class="code">${esc(s.username || '')}</span>` : esc(s.email || '')}${!s.email && store.mode === 'cloud' ? '<span class="chip s-tre">Chưa có email</span>' : ''}</td>
        <td data-l="Tài khoản">${store.mode === 'cloud' ? (s.auth_id ? chip('s-xong', 'Đã đăng ký') : chip('s-chua', 'Chưa đăng ký')) : store.mode === 'local' ? (s.must_change ? chip('s-sap_han', 'MK mặc định') : chip('s-xong', 'Đã đổi MK')) : '<span class="muted small">demo</span>'}</td>
        <td><button class="btn sm" data-act="editStaff" data-id="${s.id}">Sửa</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Đơn vị & lãnh đạo phụ trách <span class="sp"></span><button class="btn sm" data-act="editUnit">＋ Thêm đơn vị</button></h2>
      <table class="t resp"><thead><tr><th>Mã</th><th>Tên đơn vị</th><th>Lãnh đạo phụ trách (duyệt & giám sát)</th><th>Số cán bộ</th><th></th></tr></thead>
      <tbody>${db.units.map(u => `<tr><td data-l="Mã" class="code">${esc(u.code)}</td><td data-l="Tên">${esc(u.name)}</td><td data-l="Phụ trách">${esc(staff(u.leader_id).full_name)}</td><td data-l="Cán bộ">${db.staff.filter(s => s.unit_id === u.id).length}</td><td><button class="btn sm" data-act="editUnit" data-id="${u.id}">Sửa</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Kế hoạch năm mới</h2><p class="small muted">Sao chép toàn bộ đầu việc định kỳ đã duyệt của một năm sang năm tiếp theo (không sao chép tiến độ). Các năm đang có dữ liệu: ${years.join(', ') || '—'}.</p>
        <div class="toolbar"><select id="cpFrom">${years.map(y => opt(y, 'Từ năm ' + y, S.year)).join('')}</select><button class="btn pri" data-act="copyYear">Tạo kế hoạch năm kế tiếp</button></div></div>`;
  };

  // =================== HƯỚNG DẪN ===================
  VIEWS['huong-dan'] = function () {
    return `<div class="card"><h2>Quy trình điều chỉnh kế hoạch công việc</h2><div class="note">
      <b>1. Cán bộ đề xuất</b> (mục <i>Việc của tôi</i>): mở một đầu việc → <b>✏️ Đề xuất điều chỉnh</b> (nội dung, các tháng thực hiện, hạn, tỷ trọng…) hoặc <b>➖ Đề xuất bớt</b>; bấm <b>＋ Đề xuất thêm việc</b> để thêm việc định kỳ / đột xuất. Bắt buộc nêu lý do.<br>
      <b>2. Tổ trưởng duyệt cấp 1</b> (mục <i>Giao việc & duyệt</i>): duyệt thì chuyển lên Lãnh đạo phụ trách; không duyệt thì trả lại kèm lý do.<br>
      <b>3. Lãnh đạo phụ trách duyệt cấp 2</b>: chốt tỷ trọng KPI; duyệt xong kế hoạch 12 tháng được cập nhật ngay.<br>
      • Trong thời gian chờ duyệt, kế hoạch cũ vẫn giữ nguyên. Mỗi đầu việc chỉ có một đề xuất chờ duyệt tại một thời điểm; người đề xuất có thể rút lại khi chưa duyệt xong.<br>
      • Đầu việc được duyệt bớt chuyển sang "Đã bớt", không tính KPI các tháng tiếp theo nhưng tiến độ đã cập nhật vẫn được lưu.<br>
      • Tổ trưởng đề xuất thì chuyển thẳng Lãnh đạo; lãnh đạo phụ trách tự điều chỉnh trực tiếp. Mọi bước đều gửi thông báo tại mục <i>Nhắc việc</i>.</div></div>
      <div class="card"><h2>Quy tắc tính điểm KPI</h2><div class="note">
      1. Mỗi đầu việc được giao cho <b>một cán bộ chủ trì</b>, có danh sách <b>tháng thực hiện</b> và <b>ngày hạn trong tháng</b>.<br>
      2. Điểm một đầu việc trong một tháng: Hoàn thành đúng hạn = <b>${C.SCORE.ON_TIME}</b>; hoàn thành sau hạn = <b>${C.SCORE.LATE}</b>; quá hạn chưa xong = <b>% tiến độ × ${C.SCORE.OVERDUE_FACTOR}</b>; tháng chưa đến hạn và chưa xong thì <b>chưa tính</b>.<br>
      3. Lãnh đạo quản lý đơn vị có thể <b>chấm điểm đánh giá</b> (0–100) thay thế điểm tự động, kèm nhận xét chất lượng.<br>
      4. Điểm KPI của cán bộ trong kỳ = trung bình có trọng số (theo tỷ trọng KPI của từng đầu việc) của các lượt đã tính điểm.<br>
      5. Xếp loại: ${C.GRADES.map(g => `<span class="grade ${g.cls}">${g.short}</span> ${esc(g.label)} (≥ ${g.min})`).join('; ')}.<br>
      <span class="muted">Có thể điều chỉnh các mức điểm và ngưỡng trong file js/config.js.</span></div></div>
      <div class="card"><h2>Phân quyền</h2><table class="t resp"><thead><tr><th>Vai trò</th><th>Xem</th><th>Giao việc / duyệt</th><th>Cập nhật tiến độ</th><th>Chấm điểm</th><th>Nhắc việc</th></tr></thead><tbody>
      <tr><td data-l="Vai trò"><b>Lãnh đạo phụ trách</b></td><td data-l="Xem">Toàn Tổ</td><td data-l="Giao/duyệt">Toàn Tổ; quản lý cán bộ, đơn vị</td><td data-l="Tiến độ">Có</td><td data-l="Chấm điểm">Có</td><td data-l="Nhắc">Có</td></tr>
      <tr><td data-l="Vai trò"><b>Tổ trưởng</b></td><td data-l="Xem">Toàn Tổ</td><td data-l="Giao/duyệt">Đề xuất (chờ Lãnh đạo duyệt)</td><td data-l="Tiến độ">Việc của mình</td><td data-l="Chấm điểm">Không</td><td data-l="Nhắc">Cán bộ trong Tổ</td></tr>
      <tr><td data-l="Vai trò"><b>Cán bộ</b></td><td data-l="Xem">Việc của mình</td><td data-l="Giao/duyệt">Đề xuất việc đột xuất (chờ duyệt)</td><td data-l="Tiến độ">Việc của mình</td><td data-l="Chấm điểm">Không</td><td data-l="Nhắc">Không</td></tr>
      </tbody></table></div>
      <div class="card"><h2>Quy trình</h2><div class="note">
      • <b>Đầu năm:</b> Lãnh đạo phụ trách tạo kế hoạch năm (mục Cán bộ & đơn vị → Kế hoạch năm mới); Lãnh đạo rà soát, giao việc và tỷ trọng (tổng định kỳ = 100%/người).<br>
      • <b>Hằng tháng/tuần:</b> Cán bộ cập nhật trạng thái, % tiến độ, ngày hoàn thành và link minh chứng (Google Drive, văn bản…).<br>
      • <b>Việc phát sinh:</b> Cán bộ/Tổ trưởng bấm "Đề xuất việc" → Lãnh đạo phụ trách duyệt/từ chối/sửa.<br>
      • <b>Giám sát:</b> Lãnh đạo xem Tổng quan, bấm "Nhắc" với việc quá hạn/sắp đến hạn; chấm điểm chất lượng ở từng tháng của đầu việc.<br>
      • <b>Cuối kỳ:</b> Xuất bảng KPI (CSV) phục vụ đánh giá, xếp loại viên chức.</div></div>`;
  };

  // =================== MODAL: CHI TIẾT CÔNG VIỆC ===================
  function openTask(id, focusMonth, tab = 'info') {
    const t = db.tasks.find(x => x.id === id); if (!t) return;
    const tabs = [['info', 'Thông tin'], ['prog', 'Tiến độ 12 tháng'], ['rem', 'Nhắc việc']];
    let body = `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="ttab" data-id="${id}" data-tab="${k}">${l}</button>`).join('')}</div>`;
    if (tab === 'info') {
      const kv = [['Mã CV', t.code], ['Lĩnh vực', LV[lvOf(t)].label], ['Đơn vị', unit(t.unit_id).name], ['Cán bộ chủ trì', staff(t.owner_id).full_name], ['Loại / Mức độ', `${KIND[t.kind]} · ${LEVEL[t.level]}`],
        ['Trạng thái duyệt', APPR[t.approval] + (t.approval_note ? ' – ' + t.approval_note : '')], ['Tỷ trọng KPI', (t.kpi_weight || 0) + '%'],
        ['Tháng thực hiện', t.months.length === 12 ? 'Cả 12 tháng' : t.months.map(m => 'T' + m).join(', ')], ['Hạn trong tháng', 'Ngày ' + t.due_day + (t.deadline_text ? ' · ' + t.deadline_text : '')],
        ['Mã nhiệm vụ QĐ 3269', (t.qd_codes || []).join('; ')], ['Mô tả', t.description], ['Thời gian thực hiện', t.schedule], ['Thời lượng dự kiến', t.duration],
        ['Sản phẩm đầu ra (minh chứng)', t.output], ['Điều kiện tiên quyết', t.prerequisites], ['Phối hợp', t.collaborators],
        ['Người tạo / duyệt', `${staff(t.created_by).full_name} / ${t.approved_by ? staff(t.approved_by).full_name : '—'}`]];
      body += `<dl class="kv">${kv.filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    } else if (tab === 'prog') {
      body += `<div class="mgrid">${MONTHS.map(m => { const on = t.months.includes(m); if (!on) return `<div class="mcell off"><div class="mn">T${m}</div><div class="small">—</div></div>`;
        const s = status(t, m), r = rec(t, m); return `<div class="mcell" data-act="prog" data-id="${t.id}" data-m="${m}" style="${m === focusMonth ? 'outline:3px solid var(--ink);background:var(--butter2)' : ''}"><div class="mn">T${m}</div><div style="margin:4px 0">${stChip(s)}</div><div class="small muted">${r ? r.percent : 0}% · hạn ${fmt(dueDate(t, m)).slice(0, 5)}</div>${r && r.leader_score != null ? `<div class="small b">LĐ chấm: ${r.leader_score}</div>` : ''}</div>`; }).join('')}</div>
        <p class="small muted">${Perm.canUpdateProgress(me, t, db) ? 'Bấm vào tháng để cập nhật tiến độ' + (Perm.canScore(me, t, db) ? ' hoặc chấm điểm.' : '.') : 'Bạn chỉ có quyền xem.'}</p>`;
      const hist = db.progress.filter(p => p.task_id === t.id && (p.note || p.evidence_url || p.leader_note)).sort((a, b) => a.month - b.month);
      if (hist.length) body += `<h4>Ghi chú & minh chứng</h4><div class="list">${hist.map(p => `<div class="it"><b>T${p.month}</b><div class="bd">${p.note ? esc(p.note) + '<br>' : ''}${p.evidence_url ? `<a href="${esc(p.evidence_url)}" target="_blank" rel="noopener">🔗 Minh chứng</a><br>` : ''}${p.leader_note ? `<span class="small"><b>Nhận xét LĐ:</b> ${esc(p.leader_note)}</span>` : ''}</div></div>`).join('')}</div>`;
    } else {
      const rs = db.reminders.filter(r => r.task_id === t.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      body += `<div class="list">${rs.map(r => `<div class="it"><div class="av">${initials(staff(r.from_id).full_name)}</div><div class="bd"><div class="tt">${esc(staff(r.from_id).full_name)} → ${esc(staff(r.to_id).full_name)} <span class="small muted">${new Date(r.created_at).toLocaleString('vi-VN')}</span></div>${esc(r.message)}</div>${r.is_read ? chip('s-xong', 'Đã xem') : chip('s-chua', 'Chưa xem')}</div>`).join('') || '<div class="empty">Chưa có nhắc việc</div>'}</div>`;
    }
    const pc = pendingChangeOf(t.id);
    if (pc && tab === 'info') body = `<div class="note small" style="margin-bottom:12px">Đầu việc đang có đề xuất <b>${esc(CH_TYPE[pc.type].toLowerCase())}</b> – ${esc(CH_ST[pc.status].toLowerCase())}.</div>` + body;
    const prop = t.approval === 'da_duyet' && Perm.canProposeChange(me, t, db) && store.mode !== 'cloud';
    const foot = [
      prop && !pc ? `<button class="btn pri" data-act="propEdit" data-id="${t.id}">✏️ Đề xuất điều chỉnh</button><button class="btn danger" data-act="propDel" data-id="${t.id}">➖ Đề xuất bớt</button>` : '',
      Perm.canRemind(me, t, db) && t.approval === 'da_duyet' ? `<button class="btn" data-act="remind" data-id="${t.id}" data-m="${focusMonth || curMonth()}">🔔 Nhắc việc</button>` : '',
      Perm.canApprove(me, t, db) && t.approval === 'cho_duyet' ? `<button class="btn ok" data-act="approve" data-id="${t.id}">Duyệt</button><button class="btn danger" data-act="reject" data-id="${t.id}">Từ chối</button>` : '',
      Perm.canDeleteTask(me, t, db) ? `<button class="btn danger" data-act="delTask" data-id="${t.id}">Xóa</button>` : '',
      Perm.canEditTask(me, t, db) ? `<button class="btn pri" data-act="editTask" data-id="${t.id}">Sửa</button>` : ''].join('');
    modal(`<span class="code">${esc(t.code || '')}</span> ${esc(t.title)}`, body, foot);
  }

  // =================== MODAL: CẬP NHẬT TIẾN ĐỘ ===================
  function openProg(id, m) {
    const t = db.tasks.find(x => x.id === id);
    if (!Perm.canUpdateProgress(me, t, db)) return openTask(id, m, 'prog');
    const r = rec(t, m) || { status: 'chua', percent: 0 };
    const sc = Perm.canScore(me, t, db);
    modal(`Cập nhật tiến độ – T${m}/${t.year}`, `<p><span class="code">${esc(t.code || '')}</span> <b>${esc(t.title)}</b><br><span class="small muted">Chủ trì: ${esc(staff(t.owner_id).full_name)} · Hạn: ${fmt(dueDate(t, m))} · Trạng thái hiện tại: ${ST[status(t, m)]}</span></p>
      <form id="pf"><div class="row3"><label class="f"><span>Trạng thái</span><select name="status">${opt('chua', 'Chưa thực hiện', r.status)}${opt('dang', 'Đang thực hiện', r.status)}${opt('xong', 'Đã hoàn thành', r.status)}</select></label>
      <label class="f"><span>% tiến độ</span><input type="number" name="percent" min="0" max="100" value="${r.percent || 0}"></label>
      <label class="f"><span>Ngày hoàn thành</span><input type="date" name="done_date" value="${esc(r.done_date || '')}"></label></div>
      <label class="f"><span>Link minh chứng (Drive, văn bản, ảnh…)</span><input type="url" name="evidence_url" placeholder="https://" value="${esc(r.evidence_url || '')}"></label>
      <label class="f"><span>Ghi chú / khó khăn, đề xuất</span><textarea name="note">${esc(r.note || '')}</textarea></label>
      ${sc ? `<div class="note"><b>Phần lãnh đạo đánh giá</b><div class="row2" style="margin-top:8px"><label class="f"><span>Điểm đánh giá (0–100, để trống = tự động)</span><input type="number" name="leader_score" min="0" max="100" value="${r.leader_score ?? ''}"></label>
      <label class="f"><span>Nhận xét chất lượng</span><input type="text" name="leader_note" value="${esc(r.leader_note || '')}"></label></div></div>` : ''}</form>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="pSave">Lưu</button>`, box => {
        const f = box.querySelector('#pf');
        f.status.onchange = () => { if (f.status.value === 'xong') { f.percent.value = 100; if (!f.done_date.value) f.done_date.value = iso(today()); } };
        box.querySelector('#pSave').onclick = () => {
          const p = { task_id: t.id, year: t.year, month: m, status: f.status.value, percent: Math.max(0, Math.min(100, +f.percent.value || 0)),
            done_date: f.done_date.value || null, evidence_url: f.evidence_url.value.trim() || null, note: f.note.value.trim() || null };
          if (p.status === 'xong' && !p.done_date) p.done_date = iso(today());
          if (p.status !== 'xong') p.done_date = null;
          if (sc) { p.leader_score = f.leader_score.value === '' ? null : Math.max(0, Math.min(100, +f.leader_score.value)); p.leader_note = f.leader_note.value.trim() || null; }
          else { p.leader_score = r.leader_score ?? null; p.leader_note = r.leader_note ?? null; }
          closeModal(); act(() => store.upsertProgress(p), 'Đã lưu tiến độ');
        };
      });
  }

  // =================== MODAL: GIAO / ĐỀ XUẤT VIỆC ===================
  function openTaskForm(t, selfOnly) {
    const isNew = !t;
    const units = db.units.filter(u => Perm.canCreateIn(me, u.id, db));
    if (!units.length) return toast('Bạn chưa được gán đơn vị nên chưa thể tạo việc', true);
    t = t || { year: S.year, unit_id: (units.find(u => u.id === me.unit_id) || units[0]).id, owner_id: me.role === 'can_bo' || selfOnly ? me.id : '',
      kind: me.role === 'can_bo' || selfOnly ? 'dot_xuat' : 'giao_viec', months: [], due_day: 28, level: 2, kpi_weight: isLeader() ? 5 : 0, qd_codes: [], approval: 'da_duyet', code: '' };
    const mgr = () => Perm.manages(me, f.unit_id.value, db);
    let f;
    const ownersOf = u => db.staff.filter(s => s.active && s.role !== 'cho_kich_hoat' && (s.unit_id === u || (Perm.manages(me, u, db) && s.id === me.id)));
    // Lãnh đạo được điều phối: giao việc cho cán bộ đơn vị khác khi cần
    const othersOf = u => Perm.manages(me, u, db) ? db.staff.filter(s => s.active && ['can_bo', 'to_truong'].includes(s.role) && s.unit_id && s.unit_id !== u) : [];
    const cb = me.role === 'can_bo';
    const mgr0 = Perm.manages(me, t.unit_id, db), legacy = !isNew && t.approval === 'cho_duyet';
    const propEdit = !isNew && !mgr0 && !legacy;
    const dueISO = t.kind === 'dot_xuat' && t.months.length === 1 ? iso(new Date(t.year, t.months[0] - 1, t.due_day)) : '';
    modal(isNew ? (isLeader() ? 'Giao việc / thêm đầu việc' : cb ? 'Đề xuất thêm đầu việc' : 'Đề xuất giao việc') : propEdit ? 'Đề xuất điều chỉnh đầu việc' : 'Sửa đầu việc', `<form id="tf">
      ${cb && isNew ? '<div class="note" style="margin-bottom:12px">Đề xuất thêm việc định kỳ trong năm hoặc việc đột xuất phát sinh. Có thể đề xuất tỷ trọng KPI; Lãnh đạo phụ trách quyết định tỷ trọng khi duyệt. Sau khi duyệt, việc xuất hiện trong kế hoạch và được tính KPI.</div>' : ''}
      ${propEdit ? '<div class="note" style="margin-bottom:12px">Sửa nội dung, các tháng thực hiện, hạn… theo đề xuất. Kế hoạch hiện tại <b>giữ nguyên</b> cho tới khi đề xuất được duyệt.</div>' : ''}
      <div class="row3"><label class="f"><span>Đơn vị</span><select name="unit_id" ${isNew ? '' : 'disabled'}>${units.concat(isNew || units.some(u => u.id === t.unit_id) ? [] : [unit(t.unit_id)]).map(u => opt(u.id, u.name, t.unit_id)).join('')}</select></label>
      <label class="f"><span>Cán bộ chủ trì</span><select name="owner_id"></select></label>
      <label class="f"><span>Mã CV (tùy chọn)</span><input type="text" name="code" value="${esc(t.code || '')}" placeholder="VD: Q-09"></label></div>
      <div class="row2"><label class="f"><span>Tên đầu việc *</span><input type="text" name="title" required value="${esc(t.title || '')}"></label>
      <label class="f"><span>Lĩnh vực</span><select name="linh_vuc">${Object.keys(LV).map(k => opt(k, LV[k].icon + ' ' + LV[k].label, t.title ? lvOf(t) : (S.lv || 'ctsv'))).join('')}</select></label></div>
      <div class="row3"><label class="f"><span>Loại việc</span><select name="kind">${Object.entries(KIND).filter(([k]) => k !== 'ke_khai' && (isLeader() || k !== 'giao_viec' || t.kind === 'giao_viec')).map(([k, v]) => opt(k, v, t.kind)).join('')}</select></label>
      <label class="f"><span>Mức độ quan trọng</span><select name="level">${[1, 2, 3].map(l => opt(l, LEVEL[l], t.level)).join('')}</select></label>
      <label class="f"><span>Tỷ trọng KPI${mgr0 ? '' : ' đề xuất'} (%)</span><input type="number" name="kpi_weight" min="0" max="100" value="${t.kpi_weight || 0}"></label></div>
      <div id="whenDate" class="row2"><label class="f"><span>Hạn hoàn thành *</span><input type="date" name="due_date" value="${dueISO}"></label><div class="small muted" style="align-self:center">Việc đột xuất: chọn một ngày hạn cụ thể.</div></div>
      <div id="whenMonths"><label class="f"><span>Tháng thực hiện *</span><div class="checks">${MONTHS.map(m => `<label><input type="checkbox" name="m" value="${m}" ${t.months.includes(m) ? 'checked' : ''}>T${m}</label>`).join('')}
        <button type="button" class="btn sm" data-all="1">Cả năm</button><button type="button" class="btn sm" data-all="0">Bỏ chọn</button></div></label>
        <div class="row2"><label class="f"><span>Hạn trong mỗi tháng (ngày)</span><input type="number" name="due_day" min="1" max="31" value="${t.due_day || 28}"></label>
        <label class="f"><span>Mô tả thời hạn</span><input type="text" name="deadline_text" value="${esc(t.deadline_text || '')}" placeholder="VD: trước ngày 15 hằng tháng"></label></div></div>
      <label class="f"><span>Mô tả nhiệm vụ</span><textarea name="description">${esc(t.description || '')}</textarea></label>
      <div class="row2"><label class="f"><span>Sản phẩm đầu ra (minh chứng KPI)</span><textarea name="output">${esc(t.output || '')}</textarea></label>
      <label class="f"><span>Cán bộ / bộ phận phối hợp</span><textarea name="collaborators">${esc(t.collaborators || '')}</textarea></label></div>
      <label class="f"><span>Mã nhiệm vụ QĐ 3269 (Điều 10)</span><input type="text" id="qdSearch" placeholder="Lọc nhiệm vụ…"><div class="checks" id="qdBox" style="max-height:160px;overflow:auto;margin-top:6px"></div></label>
      <div id="apprBox"></div></form>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="tSave">${isNew ? (isLeader() ? 'Giao việc' : 'Gửi đề xuất') : propEdit ? 'Gửi đề xuất' : 'Lưu'}</button>`, box => {
        f = box.querySelector('#tf');
        const fillOwners = () => {
          const os = me.role === 'can_bo' || selfOnly ? [me] : ownersOf(f.unit_id.value);
          const ot = me.role === 'can_bo' || selfOnly ? [] : othersOf(f.unit_id.value);
          f.owner_id.innerHTML = `<optgroup label="Cán bộ trong đơn vị">${os.map(s => opt(s.id, s.full_name, t.owner_id)).join('')}</optgroup>` +
            (ot.length ? `<optgroup label="Điều phối từ đơn vị khác">${ot.map(s => opt(s.id, `${s.full_name} (${unit(s.unit_id).code})`, t.owner_id)).join('')}</optgroup>` : '');
        };
        const sel = new Set(t.qd_codes || []);
        const fillQd = () => {
          const q = box.querySelector('#qdSearch').value.toLowerCase();
          const ds = db.duties.filter(d => !d.unit_id || d.unit_id === f.unit_id.value || sel.has(d.code)).filter(d => !q || (d.code + ' ' + d.content).toLowerCase().includes(q));
          box.querySelector('#qdBox').innerHTML = ds.map(d => `<label title="${esc(d.content)}"><input type="checkbox" value="${esc(d.code)}" ${sel.has(d.code) ? 'checked' : ''}><b>${esc(d.code)}</b> ${esc(d.content.slice(0, 48))}</label>`).join('');
        };
        const fillAppr = () => {
          box.querySelector('#apprBox').innerHTML = mgr() ? `<label class="f"><span>Trạng thái duyệt</span><select name="approval">${Object.entries(APPR).map(([k, v]) => opt(k, v, t.approval || 'da_duyet')).join('')}</select></label>`
            : legacy ? `<div class="note">Việc sẽ được gửi tới <b>${esc(staff(unit(f.unit_id.value).leader_id).full_name)}</b> (lãnh đạo phụ trách) để duyệt.</div>`
            : `<label class="f"><span>Lý do đề xuất *</span><textarea name="reason" placeholder="VD: lịch tuyển sinh năm nay dời sang tháng 8; phát sinh nhiệm vụ mới theo kế hoạch của Trường…"></textarea></label>
               <div class="note small">Quy trình duyệt: ${Perm.needsTT(me, f.unit_id.value, db) ? `<b>Tổ trưởng</b> (${esc(db.staff.filter(s => s.active && s.role === 'to_truong' && s.unit_id === f.unit_id.value).map(s => s.full_name).join(', '))}) → ` : ''}<b>Lãnh đạo phụ trách</b> ${esc(staff(unit(f.unit_id.value).leader_id).full_name)}.</div>`;
        };
        const fillKind = () => { const dx = f.kind.value === 'dot_xuat'; box.querySelector('#whenDate').classList.toggle('hidden', !dx); box.querySelector('#whenMonths').classList.toggle('hidden', dx); };
        fillOwners(); fillQd(); fillAppr(); fillKind();
        f.unit_id.onchange = () => { fillOwners(); fillQd(); fillAppr(); };
        f.kind.onchange = fillKind;
        box.querySelector('#qdSearch').oninput = fillQd;
        box.querySelector('#qdBox').onchange = e => { e.target.checked ? sel.add(e.target.value) : sel.delete(e.target.value); };
        box.querySelectorAll('[data-all]').forEach(b => b.onclick = () => f.querySelectorAll('input[name=m]').forEach(c => c.checked = b.dataset.all === '1'));
        box.querySelector('#tSave').onclick = () => {
          const o = Object.assign({}, t, {
            unit_id: f.unit_id.value, owner_id: f.owner_id.value, code: f.code.value.trim() || null, title: f.title.value.trim(), kind: f.kind.value, linh_vuc: f.linh_vuc.value,
            level: +f.level.value, kpi_weight: Math.max(0, +f.kpi_weight.value || 0), description: f.description.value.trim() || null,
            output: f.output.value.trim() || null, collaborators: f.collaborators.value.trim() || null, qd_codes: [...sel].sort(), year: t.year || S.year
          });
          if (!o.title) return toast('Vui lòng nhập tên đầu việc', true);
          if (!o.owner_id) return toast('Vui lòng chọn cán bộ chủ trì', true);
          if (o.kind === 'dot_xuat') {
            if (!f.due_date.value) return toast('Vui lòng chọn hạn hoàn thành', true);
            const d = new Date(f.due_date.value + 'T00:00:00');
            if (d.getFullYear() !== o.year) return toast('Hạn hoàn thành phải thuộc năm ' + o.year, true);
            o.months = [d.getMonth() + 1]; o.due_day = d.getDate(); o.deadline_text = 'Hạn ' + fmt(d); o.due_date = f.due_date.value;
          } else {
            o.months = [...f.querySelectorAll('input[name=m]:checked')].map(c => +c.value);
            if (!o.months.length) return toast('Vui lòng chọn ít nhất một tháng', true);
            o.due_day = Math.max(1, Math.min(31, +f.due_day.value || 28)); o.deadline_text = f.deadline_text.value.trim() || null;
          }
          if (mgr() || legacy) {
            o.approval = mgr() ? f.approval.value : 'cho_duyet';
            closeModal(); return act(() => store.upsertTask(o), mgr() ? 'Đã lưu đầu việc' : 'Đã gửi đề xuất, chờ lãnh đạo duyệt');
          }
          const reason = f.reason.value.trim(); if (!reason) return toast('Vui lòng nêu lý do đề xuất', true);
          if (store.mode === 'cloud') return toast('Chế độ Supabase chưa hỗ trợ đề xuất điều chỉnh – hãy dùng máy chủ nội bộ', true);
          const p = Object.assign({}, o); ['id', 'approval', 'approved_by', 'created_by', 'created_at', 'updated_at', 'approval_note'].forEach(k => delete p[k]);
          closeModal(); act(() => store.addChange({ type: isNew ? 'them' : 'sua', task_id: isNew ? null : t.id, unit_id: o.unit_id, reason, proposed: p }),
            Perm.needsTT(me, o.unit_id, db) ? 'Đã gửi đề xuất – chờ Tổ trưởng duyệt' : 'Đã gửi đề xuất – chờ Lãnh đạo duyệt');
        };
      });
  }

  // =================== ĐỀ XUẤT ĐIỀU CHỈNH KẾ HOẠCH ===================
  const monthsTxt = ms => !ms || !ms.length ? '—' : ms.length === 12 ? 'Cả 12 tháng' : ms.map(m => 'T' + m).join(', ');
  const CH_FIELDS = [['title', 'Tên đầu việc'], ['owner_id', 'Cán bộ chủ trì', v => staff(v).full_name], ['months', 'Tháng thực hiện', monthsTxt], ['due_day', 'Hạn trong tháng', v => v ? 'Ngày ' + v : '—'],
    ['deadline_text', 'Mô tả thời hạn'], ['kind', 'Loại việc', v => KIND[v] || v], ['level', 'Mức độ', v => LEVEL[v] || v], ['kpi_weight', 'Tỷ trọng KPI', v => (v || 0) + '%'],
    ['description', 'Mô tả'], ['output', 'Sản phẩm đầu ra'], ['collaborators', 'Phối hợp'], ['qd_codes', 'Mã QĐ 3269', v => (v || []).join(', ') || '—'], ['code', 'Mã CV']];
  const fv = (f, v) => f[2] ? f[2](v) : (v == null || v === '' ? '—' : String(v));
  function chDiff(c) {
    if (c.type === 'bot') { const b = c.before || {}; return `<div class="small">Bớt đầu việc <b>${esc(b.title || '')}</b> · ${esc(monthsTxt(b.months))} · tỷ trọng ${b.kpi_weight || 0}%</div>`; }
    if (c.type === 'them') { const p = c.proposed || {};
      return `<table class="t diff"><tbody>${CH_FIELDS.filter(f => p[f[0]] != null && p[f[0]] !== '' && !(Array.isArray(p[f[0]]) && !p[f[0]].length)).map(f => `<tr><td class="b">${f[1]}</td><td>${esc(fv(f, p[f[0]]))}</td></tr>`).join('')}</tbody></table>`; }
    const b = c.before || {}, p = c.proposed || {};
    const nz = v => Array.isArray(v) ? [...v].sort() : (v === '' || v == null ? null : v);
    const rows = CH_FIELDS.filter(f => JSON.stringify(nz(b[f[0]])) !== JSON.stringify(nz(p[f[0]])));
    return rows.length ? `<table class="t diff"><thead><tr><th>Nội dung</th><th>Hiện tại</th><th>Đề xuất</th></tr></thead><tbody>${rows.map(f => `<tr><td class="b">${f[1]}</td><td class="old">${esc(fv(f, b[f[0]]))}</td><td class="new">${esc(fv(f, p[f[0]]))}</td></tr>`).join('')}</tbody></table>`
      : '<div class="small muted">Không có thay đổi so với hiện tại</div>';
  }
  const chTitle = c => (c.proposed && c.proposed.title) || (c.before && c.before.title) || '';
  function chTrail(c) {
    const st = [`${esc(staff(c.created_by).full_name)} đề xuất ${new Date(c.created_at).toLocaleDateString('vi-VN')}`];
    if (c.tt_by) st.push(`TT ${esc(staff(c.tt_by).full_name)}${c.status === 'tu_choi' && !c.ptp_by ? ' không duyệt' : ' đã duyệt'}${c.tt_note ? ': “' + esc(c.tt_note) + '”' : ''}`);
    if (c.ptp_by) st.push(`Lãnh đạo ${esc(staff(c.ptp_by).full_name)}${c.status === 'tu_choi' ? ' không duyệt' : ' đã duyệt'}${c.ptp_note ? ': “' + esc(c.ptp_note) + '”' : ''}`);
    return st.join(' → ');
  }
  function chCard(c, actions) {
    return `<div class="it chg"><div class="bd"><div class="tt">${chip('ch-' + c.type, CH_TYPE[c.type])} ${esc(chTitle(c))} ${chip(CH_CLS[c.status], CH_ST[c.status])}</div>
      <div class="small muted">${esc(unit(c.unit_id).code)} · Chủ trì: ${esc(staff(c.owner_id).full_name)} · ${chTrail(c)}</div>
      <div class="small" style="margin:6px 0"><b>Lý do:</b> ${esc(c.reason || '')}</div>${chDiff(c)}</div>
      ${actions ? `<div class="chact">${actions}</div>` : ''}</div>`;
  }
  function reviewForm(id, ok) {
    const c = db.changes.find(x => x.id === id); if (!c) return;
    const final = c.status === 'cho_ptp', withW = ok && final && c.proposed;
    const cur = withW ? live().filter(t => t.owner_id === c.owner_id && t.kind === 'dinh_ky' && t.id !== c.task_id).reduce((a, t) => a + (+t.kpi_weight || 0), 0) : 0;
    modal(ok ? (final ? 'Duyệt đề xuất (cấp Lãnh đạo phụ trách)' : 'Duyệt đề xuất (cấp Tổ trưởng)') : 'Không duyệt đề xuất', `<div class="list">${chCard(c)}</div>
      ${withW ? `<div class="row2" style="margin-top:12px"><label class="f"><span>Tỷ trọng KPI được duyệt (%)</span><input type="number" id="rvW" min="0" max="100" value="${+c.proposed.kpi_weight || 0}"></label>
        <div class="small muted" style="align-self:center">Tổng tỷ trọng các việc định kỳ khác của ${esc(staff(c.owner_id).full_name)}: <b>${cur}%</b>${c.proposed.kind === 'dinh_ky' ? ' – cộng việc này nên bằng 100%.' : '.'}</div></div>` : ''}
      <label class="f" style="margin-top:12px"><span>${ok ? 'Ghi chú (không bắt buộc)' : 'Lý do không duyệt *'}</span><textarea id="rvN"></textarea></label>
      ${ok && !final ? '<div class="note small">Sau khi Tổ trưởng duyệt, đề xuất được chuyển tới Lãnh đạo phụ trách phụ trách.</div>' : ''}${ok && final ? '<div class="note small">Duyệt xong, kế hoạch 12 tháng được cập nhật ngay.</div>' : ''}`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn ${ok ? 'ok' : 'danger'}" id="rvOk">${ok ? 'Duyệt' : 'Không duyệt'}</button>`, box => {
        box.querySelector('#rvOk').onclick = () => {
          const note = box.querySelector('#rvN').value.trim(); if (!ok && !note) return toast('Vui lòng nêu lý do', true);
          const w = box.querySelector('#rvW');
          closeModal(); act(() => store.reviewChange(id, ok, note, w ? { kpi_weight: w.value } : null), ok ? (final ? 'Đã duyệt – kế hoạch đã cập nhật' : 'Đã duyệt, chuyển Lãnh đạo') : 'Đã trả lại đề xuất');
        };
      });
  }
  function removeForm(id) {
    const t = db.tasks.find(x => x.id === id);
    modal('Đề xuất bớt đầu việc', `<p><span class="code">${esc(t.code || '')}</span> <b>${esc(t.title)}</b><br><span class="small muted">${esc(monthsTxt(t.months))} · tỷ trọng ${t.kpi_weight || 0}%</span></p>
      <label class="f"><span>Lý do đề xuất bớt *</span><textarea id="rmR" placeholder="VD: nhiệm vụ đã chuyển cho bộ phận khác theo phân công mới…"></textarea></label>
      <div class="note small">Đề xuất được gửi ${Perm.needsTT(me, t.unit_id, db) ? '<b>Tổ trưởng</b> duyệt, sau đó ' : ''}<b>Lãnh đạo phụ trách</b> duyệt. Khi được duyệt, đầu việc chuyển sang "Đã bớt"; tiến độ đã cập nhật vẫn được lưu.</div>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn danger" id="rmOk">Gửi đề xuất bớt</button>`, box => {
        box.querySelector('#rmOk').onclick = () => { const r = box.querySelector('#rmR').value.trim(); if (!r) return toast('Vui lòng nêu lý do', true);
          closeModal(); act(() => store.addChange({ type: 'bot', task_id: id, reason: r }), 'Đã gửi đề xuất bớt việc'); };
      });
  }

  function remindForm(id, m) {
    const t = db.tasks.find(x => x.id === id); const o = staff(t.owner_id);
    const def = `Đề nghị đ/c ${o.full_name} khẩn trương thực hiện và cập nhật tiến độ việc "${t.title}" (tháng ${m}, hạn ${fmt(dueDate(t, m))}).`;
    modal('Gửi nhắc việc', `<p>Tới: <b>${esc(o.full_name)}</b></p><label class="f"><span>Nội dung</span><textarea id="rm">${esc(def)}</textarea></label>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="rSend">Gửi</button>`, box => {
        box.querySelector('#rSend').onclick = () => { const msg = box.querySelector('#rm').value.trim(); if (!msg) return; closeModal(); act(() => store.addReminder({ task_id: id, to_id: t.owner_id, message: msg }), 'Đã gửi nhắc việc'); };
      });
  }
  async function notifyDecision(t, ok, note) {
    const to = [...new Set([t.owner_id, t.created_by].filter(x => x && x !== me.id))];
    const msg = ok ? `Đã DUYỆT ${KIND[t.kind].toLowerCase()} "${t.title}" (tỷ trọng KPI ${+t.kpi_weight || 5}%). Đề nghị triển khai và cập nhật tiến độ đúng hạn.`
      : `KHÔNG DUYỆT đề xuất "${t.title}"${note ? '. Lý do: ' + note : ''}.`;
    for (const id of to) { try { await store.addReminder({ task_id: t.id, to_id: id, message: msg }); } catch (e) { console.warn(e); } }
  }
  function rejectForm(id) {
    modal('Từ chối đề xuất', `<label class="f"><span>Lý do (gửi lại người đề xuất)</span><textarea id="rj"></textarea></label>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn danger" id="rjOk">Từ chối</button>`, box => {
        box.querySelector('#rjOk').onclick = () => { const t = db.tasks.find(x => x.id === id), note = box.querySelector('#rj').value.trim();
          closeModal(); act(async () => { await store.upsertTask(Object.assign({}, t, { approval: 'tu_choi', approval_note: note || null })); await notifyDecision(t, false, note); }, 'Đã từ chối và thông báo cho cán bộ'); };
      });
  }
  function staffForm(id) {
    const s = db.staff.find(x => x.id === id) || { full_name: '', title: 'Chuyên viên', role: 'can_bo', unit_id: '', email: '', active: true };
    modal(id ? 'Sửa cán bộ' : 'Thêm cán bộ', `<form id="sf"><div class="row2"><label class="f"><span>Họ và tên *</span><input type="text" name="full_name" value="${esc(s.full_name)}"></label>
      <label class="f"><span>Chức danh</span><input type="text" name="title" value="${esc(s.title || '')}"></label></div>
      <div class="row3"><label class="f"><span>Vai trò</span><select name="role">${Object.entries(ROLE_LABEL).map(([k, v]) => opt(k, v, s.role)).join('')}</select></label>
      <label class="f"><span>Đơn vị</span><select name="unit_id"><option value="">— (Lãnh đạo Phòng)</option>${db.units.map(u => opt(u.id, u.name, s.unit_id)).join('')}</select></label>
      <label class="f"><span>Hoạt động</span><select name="active">${opt('1', 'Đang hoạt động', s.active ? '1' : '0')}${opt('0', 'Ngừng hoạt động', s.active ? '1' : '0')}</select></label></div>
      ${store.mode === 'local' ? `<div class="row2"><label class="f"><span>Tên đăng nhập ${id ? '' : '(để trống = tự tạo, VD: quyennm)'}</span><input type="text" name="username" value="${esc(s.username || '')}" autocomplete="off"></label>
      <label class="f"><span>Email (không bắt buộc)</span><input type="email" name="email" value="${esc(s.email || '')}"></label></div>
      ${id ? `<p><button type="button" class="btn sm" id="sPw">Đặt lại mật khẩu về mặc định</button> <span class="small muted">${s.must_change ? 'Cán bộ chưa đổi mật khẩu mặc định' : ''}</span></p>` : ''}`
      : `<label class="f"><span>Email đăng nhập ${store.mode === 'cloud' ? '(cán bộ dùng email này để đăng ký tài khoản)' : ''}</span><input type="email" name="email" value="${esc(s.email || '')}"></label>`}
      <div class="note small">Lãnh đạo phụ trách được giám sát và duyệt việc của đơn vị mà mình được chọn là "Lãnh đạo phụ trách" (mục Đơn vị). Tổ trưởng xem được toàn Tổ và đề xuất giao việc.</div></form>`,
      `${id ? '<button class="btn danger" id="sDel">Xóa</button>' : ''}<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="sSave">Lưu</button>`, box => {
        const f = box.querySelector('#sf');
        box.querySelector('#sSave').onclick = () => {
          if (!f.full_name.value.trim()) return toast('Nhập họ tên', true);
          const o = Object.assign({}, s, { full_name: f.full_name.value.trim(), title: f.title.value.trim(), role: f.role.value, unit_id: f.unit_id.value || null, email: f.email.value.trim().toLowerCase() || null, active: f.active.value === '1' });
          if (f.username) o.username = f.username.value.trim().toLowerCase();
          delete o.must_change;
          closeModal(); act(async () => { const r = await store.upsertStaff(o); if (r && !id) alert(`Đã tạo tài khoản cho ${o.full_name}\n\nTên đăng nhập: ${r.username}\nMật khẩu ban đầu: ${r.default_password}\n(cán bộ phải đổi mật khẩu ở lần đăng nhập đầu)`); }, 'Đã lưu cán bộ');
        };
        const pw = box.querySelector('#sPw'); if (pw) pw.onclick = () => { if (confirm('Đặt lại mật khẩu của ' + s.full_name + ' về mặc định?')) { closeModal(); act(async () => { const r = await store.resetStaffPassword(id); alert(`Tên đăng nhập: ${r.username}\nMật khẩu mới: ${r.default_password}\n(cán bộ phải đổi ở lần đăng nhập sau)`); }); } };
        const d = box.querySelector('#sDel'); if (d) d.onclick = () => { if (confirm('Xóa cán bộ ' + s.full_name + '?')) { closeModal(); act(() => store.deleteStaff(id), 'Đã xóa'); } };
      });
  }
  function unitForm(id) {
    const u = db.units.find(x => x.id === id) || { code: '', name: '', leader_id: '' };
    const leaders = db.staff.filter(s => ['truong_phong', 'pho_truong_phong'].includes(s.role));
    modal(id ? 'Sửa đơn vị' : 'Thêm đơn vị', `<form id="uf"><div class="row2"><label class="f"><span>Mã đơn vị</span><input type="text" name="code" value="${esc(u.code)}"></label>
      <label class="f"><span>Tên đơn vị</span><input type="text" name="name" value="${esc(u.name)}"></label></div>
      <label class="f"><span>Lãnh đạo phụ trách</span><select name="leader_id"><option value="">—</option>${leaders.map(s => opt(s.id, s.full_name + ' – ' + ROLE_LABEL[s.role], u.leader_id)).join('')}</select></label></form>`,
      `<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="uSave">Lưu</button>`, box => {
        const f = box.querySelector('#uf');
        box.querySelector('#uSave').onclick = () => { if (!f.code.value.trim() || !f.name.value.trim()) return toast('Nhập mã và tên', true); closeModal(); act(() => store.upsertUnit(Object.assign({}, u, { code: f.code.value.trim(), name: f.name.value.trim(), leader_id: f.leader_id.value || null })), 'Đã lưu đơn vị'); };
      });
  }
  async function copyYear() {
    const from = +$('#cpFrom').value, to = from + 1;
    const src = db.tasks.filter(t => t.year === from && t.approval === 'da_duyet' && t.kind === 'dinh_ky');
    const exist = new Set(db.tasks.filter(t => t.year === to).map(t => t.code + '|' + t.owner_id));
    const todo = src.filter(t => !exist.has(t.code + '|' + t.owner_id));
    if (!todo.length) return toast(`Năm ${to} đã có đủ các đầu việc định kỳ`, true);
    if (!confirm(`Sao chép ${todo.length} đầu việc định kỳ từ năm ${from} sang năm ${to}?`)) return;
    await act(async () => { for (const t of todo) { const o = Object.assign({}, t, { year: to }); delete o.id; delete o.created_at; delete o.updated_at; await store.upsertTask(o); } }, `Đã tạo kế hoạch năm ${to}`);
    S.year = to; route();
  }
  function csv(name, rows) {
    const s = '﻿' + rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click();
  }
  const pwMin = () => store.mode === 'local' ? 6 : 8;
  function userMenu() {
    const demo = store.mode === 'demo';
    modal('Tài khoản', `<p><b>${esc(me.full_name)}</b><br>${esc(me.title || '')}<br><span class="muted">${esc(ROLE_LABEL[me.role])} · ${esc(me.unit_id ? unit(me.unit_id).name : 'Lãnh đạo phụ trách')}</span></p>
      ${demo ? `<div class="note"><b>Chế độ demo</b> – dữ liệu lưu trong trình duyệt này.<label class="f" style="margin-top:8px"><span>Ngày giả lập (xem thử tình trạng giữa năm)</span><input type="date" id="fake" value="${esc(db.settings.fakeToday || '')}"></label>
        <button class="btn sm" id="fakeOk">Áp dụng</button> <button class="btn sm" id="fakeClr">Dùng ngày thực</button> <button class="btn sm danger" id="reset">Khôi phục dữ liệu gốc</button></div>`
        : `${store.mode === 'local' ? `<p class="small muted">Tên đăng nhập: <span class="code">${esc(me.username || '')}</span> · Máy chủ nội bộ: <b>${esc(location.host)}</b></p><label class="f"><span>Mật khẩu hiện tại</span><input type="password" id="opw" autocomplete="current-password"></label>` : ''}<label class="f"><span>Đổi mật khẩu</span><input type="password" id="npw" autocomplete="new-password" placeholder="Mật khẩu mới (≥ ${pwMin()} ký tự)"></label><button class="btn sm" id="pwOk">Đổi mật khẩu</button>`}`,
      `<button class="btn" id="out">${demo ? 'Đổi người dùng' : 'Đăng xuất'}</button>`, box => {
        box.querySelector('#out').onclick = async () => { await store.logout(); closeModal(); boot(); };
        if (demo) {
          box.querySelector('#fakeOk').onclick = () => { closeModal(); act(() => store.setSetting('fakeToday', box.querySelector('#fake').value || null), 'Đã đặt ngày giả lập'); };
          box.querySelector('#fakeClr').onclick = () => { closeModal(); act(() => store.setSetting('fakeToday', null), 'Đã dùng ngày thực'); };
          box.querySelector('#reset').onclick = () => { if (confirm('Xóa toàn bộ dữ liệu demo và khôi phục dữ liệu gốc?')) { store.reset(); location.reload(); } };
        } else box.querySelector('#pwOk').onclick = () => { const v = box.querySelector('#npw').value, o = box.querySelector('#opw'); if (v.length < pwMin()) return toast(`Mật khẩu tối thiểu ${pwMin()} ký tự`, true); act(() => store.updatePassword(v, o ? o.value : undefined), 'Đã đổi mật khẩu'); };
      });
  }

  // =================== TỰ KÊ KHAI VIỆC ĐÃ LÀM (trước phân công VTVL) ===================
  const KK = C.KE_KHAI || null;
  const KK_RES = { xong: 'Đã hoàn thành', tx: 'Thường xuyên (đang duy trì)', dang: 'Đang thực hiện', chua: 'Chưa hoàn thành' };
  const myKK = (ownerId) => db.tasks.filter(t => t.kind === 'ke_khai' && t.owner_id === (ownerId || me.id)).sort((a, b) => (a.months[0] || 0) - (b.months[0] || 0) || a.title.localeCompare(b.title));
  function kkForm(t) {
    if (!KK) return;
    const isNew = !t, last = t ? Math.max(...t.months) : null, r0 = t ? rec(t, last) : null;
    const res0 = r0 ? (r0.status === 'xong' && t.deadline_text === 'Thường xuyên' ? 'tx' : r0.status) : 'xong';
    const endOf = m => iso(new Date(KK.year, m, 0));
    modal(isNew ? `📝 Kê khai việc đã làm – ${esc(KK.label)}` : 'Sửa việc tự kê khai', `
      <div class="note small" style="margin-bottom:12px">Kê khai các việc anh/chị <b>đã thực hiện từ ${esc(KK.label)}</b> (năm học ${KK.year}–${KK.year + 1}, trước khi phân công vị trí việc làm). Việc kê khai được đưa vào <b>báo cáo giao ban, học kỳ, năm học</b>; không tính vào điểm KPI.</div>
      <form id="kf">
        <label class="f"><span>Tên công việc *</span><input type="text" name="title" required value="${esc(t ? t.title : '')}" placeholder="VD: Tổ chức Tuần sinh hoạt công dân – sinh viên khóa 2026"></label>
        <div class="row2"><label class="f"><span>Lĩnh vực</span><select name="linh_vuc">${['ctsv', 'ts', 'chung'].map(k => opt(k, LV[k].label, t ? lvOf(t) : 'ctsv')).join('')}</select></label>
        <div class="f"><span>Tháng thực hiện *</span><div class="kk-ms">${KK.months.map(m => `<label><input type="checkbox" name="m" value="${m}" ${t && t.months.includes(m) ? 'checked' : ''}> T${m}</label>`).join('')}</div></div></div>
        <div class="row3"><label class="f"><span>Kết quả</span><select name="res">${Object.entries(KK_RES).map(([k, v]) => opt(k, v, res0)).join('')}</select></label>
        <label class="f"><span>Ngày hoàn thành</span><input type="date" name="done" value="${esc(r0 && r0.done_date || '')}" min="${KK.year}-${String(KK.months[0]).padStart(2, '0')}-01" max="${endOf(KK.months[KK.months.length - 1])}"></label>
        <label class="f"><span>Link minh chứng</span><input type="url" name="ev" placeholder="https://" value="${esc(r0 && r0.evidence_url || '')}"></label></div>
        <label class="f"><span>Sản phẩm / kết quả cụ thể</span><textarea name="output" rows="2" placeholder="Quyết định, kế hoạch, báo cáo, danh sách…">${esc(t ? t.output || '' : '')}</textarea></label>
        <label class="f"><span>Cán bộ / đơn vị phối hợp</span><input type="text" name="collab" value="${esc(t ? t.collaborators || '' : '')}"></label>
        <label class="f"><span>Lý do chưa hoàn thành / hướng khắc phục / ghi chú</span><textarea name="note" rows="2">${esc(r0 && r0.note || '')}</textarea></label>
      </form>`,
      `${t && Perm.canDeleteTask(me, t, db) ? `<button class="btn danger" id="kDel">Xóa</button>` : ''}<span class="grow"></span><button class="btn" data-act="close">Hủy</button>${isNew ? '<button class="btn" id="kMore">Lưu & kê khai tiếp</button>' : ''}<button class="btn pri" id="kSave">Lưu</button>`, box => {
        const f = box.querySelector('#kf');
        const save = async more => {
          const months = [...f.querySelectorAll('[name=m]:checked')].map(x => +x.value).sort((a, b) => a - b);
          if (!f.title.value.trim()) return toast('Nhập tên công việc', true);
          if (!months.length) return toast('Chọn ít nhất một tháng thực hiện', true);
          const tx = f.res.value === 'tx', res = tx ? 'xong' : f.res.value, lastM = months[months.length - 1];
          let done = f.done.value || null;
          if (res === 'xong') { if (!done || done > endOf(lastM)) done = endOf(lastM); }
          const o = Object.assign({}, t || {}, {
            year: KK.year, unit_id: t ? t.unit_id : (me.unit_id || (db.units[0] || {}).id), owner_id: t ? t.owner_id : me.id, kind: 'ke_khai', code: 'KK',
            title: f.title.value.trim(), linh_vuc: f.linh_vuc.value, months, due_day: 31, level: 3, kpi_weight: 0, qd_codes: t ? t.qd_codes || [] : [],
            output: f.output.value.trim() || null, collaborators: f.collab.value.trim() || null, approval: 'da_duyet',
            deadline_text: tx ? 'Thường xuyên' : (t && t.deadline_text !== 'Thường xuyên' ? t.deadline_text : null),
            description: t ? t.description : 'Việc tự kê khai (thực hiện trước khi phân công vị trí việc làm)'
          });
          try {
            const saved = await store.upsertTask(o);
            const id = (saved && saved.id) || o.id;
            for (const m of months) {
              const isLast = m === lastM;
              const st = res === 'xong' ? 'xong' : (isLast ? res : 'xong');
              await store.upsertProgress({ task_id: id, year: KK.year, month: m, status: st, percent: st === 'xong' ? 100 : (st === 'dang' ? 50 : 0),
                done_date: st === 'xong' ? (isLast ? done : endOf(m)) : null, evidence_url: isLast ? (f.ev.value.trim() || null) : null,
                note: isLast ? (f.note.value.trim() || null) : null });
            }
            toast(isNew ? 'Đã ghi nhận việc kê khai' : 'Đã cập nhật'); RP = null; await reload();
            if (more) kkForm(); else closeModal();
          } catch (e) { console.error(e); toast(e.message || String(e), true); }
        };
        box.querySelector('#kSave').onclick = () => save(false);
        const mo = box.querySelector('#kMore'); if (mo) mo.onclick = () => save(true);
        const de = box.querySelector('#kDel'); if (de) de.onclick = () => { if (confirm('Xóa việc tự kê khai này?')) { closeModal(); RP = null; act(() => store.deleteTask(t.id), 'Đã xóa'); } };
      });
  }
  function kkCard(ownerId) {
    if (!KK) return '';
    const list = myKK(ownerId);
    return `<div class="card kk-card"><h2>📝 Việc tự kê khai ${esc(KK.label)} <span class="small muted">(năm học ${KK.year}–${KK.year + 1}, trước phân công vị trí việc làm)</span><span class="sp"></span>
      ${!ownerId || ownerId === me.id ? `<button class="btn pri sm" data-act="kkNew">＋ Kê khai việc đã làm</button>` : ''}</h2>
      ${list.length ? `<table class="t resp"><thead><tr><th>Công việc</th><th>Lĩnh vực</th><th>Tháng</th><th>Kết quả</th><th>Sản phẩm</th></tr></thead><tbody>${list.map(t => {
        const lm = Math.max(...t.months), r = rec(t, lm), s = r ? (r.status === 'xong' && t.deadline_text === 'Thường xuyên' ? 'tx' : r.status) : 'chua';
        return `<tr class="clk" data-act="kkEdit" data-id="${t.id}"><td data-l="Công việc">${esc(t.title)}</td><td data-l="Lĩnh vực">${lvChip(t)}</td><td data-l="Tháng">${t.months.map(m => 'T' + m).join(', ')}</td>
          <td data-l="Kết quả">${chip(s === 'xong' || s === 'tx' ? 's-xong' : s === 'dang' ? 's-dang' : 's-tre', KK_RES[s] || s)}</td><td data-l="Sản phẩm" class="small">${esc(t.output || '')}</td></tr>`; }).join('')}</tbody></table>`
        : `<div class="empty">Chưa kê khai việc nào. Bấm “＋ Kê khai việc đã làm” để ghi lại các việc đã thực hiện từ ${esc(KK.label)} – dùng cho báo cáo giao ban T9–10, T11–12, học kỳ I và năm học.</div>`}</div>`;
  }

  // =================== BÁO CÁO GIAO BAN ĐỊNH KỲ ===================
  const R = window.REPORT;
  const RST = { xong: 'Hoàn thành', tx: 'Thường xuyên', dang: 'Đang thực hiện', chua: 'Chưa hoàn thành' };
  const RP_ST = { nhap: 'Bản nháp', da_gui: 'Đã gửi' };
  let RP = null;                                   // báo cáo đang soạn (bản làm việc trên màn hình)
  const givenName = n => (n || '').trim().split(/\s+/).slice(-1)[0] || '';
  const dc = id => { const s = staff(id); return s.id ? 'Đ/c ' + givenName(s.full_name) : ''; };
  const teamUnits = () => db.units.filter(u => Perm.canTeamReport(me, u.id, db));
  const rpStaffList = () => {
    if (me.role === 'can_bo') return [me];
    const us = new Set(visUnits().map(u => u.id).concat(me.unit_id ? [me.unit_id] : []));
    return db.staff.filter(s => s.active && (s.id === me.id || us.has(s.unit_id)) && db.tasks.some(t => t.owner_id === s.id && t.approval === 'da_duyet'));
  };
  // Các kỳ báo cáo: từ đầu năm học có việc kê khai (T8/2026) đến hết năm kế hoạch lớn nhất
  function rpPeriods(type) {
    const ys = db.tasks.map(t => t.year).concat([S.year, C.DEFAULT_YEAR]);
    const y0 = KK ? KK.year : Math.min(...ys), m0 = KK ? KK.months[0] : 1, y1 = Math.max(...ys);
    const out = []; let p = R.of(type, y0, m0);
    while (p.y < y1 || (p.y === y1 && p.m <= 12)) { out.push(p); p = R.next(p); }
    return out;
  }
  function rpDefaultPeriod(type, list) {
    const d = new Date(today().getTime() - 15 * DAY);
    const p = R.of(type, d.getFullYear(), d.getMonth() + 1);
    return list.find(x => x.key === p.key) || (p.y < list[0].y ? list[0] : list[list.length - 1]);
  }
  const findReport = (kind, pkey, id) => (db.reports || []).find(r => r.kind === kind && r.pkey === pkey && (kind === 'to' ? r.unit_id === id : r.staff_id === id));
  const natCode = (a, b) => String(a.t.code || '').localeCompare(String(b.t.code || ''), 'vi', { numeric: true });
  function tasksIn(p, pick) {
    const ms = R.months(p), out = [];
    db.tasks.filter(t => t.approval === 'da_duyet' && pick(t)).forEach(t => {
      const tm = ms.filter(x => x.y === t.year && (t.months || []).includes(x.m));
      if (tm.length) out.push({ t, tm });
    });
    const lvO = { ctsv: 0, ts: 1, chung: 2 };
    return out.sort((a, b) => (lvO[lvOf(a.t)] - lvO[lvOf(b.t)]) || natCode(a, b));
  }
  function doneRow({ t, tm }) {
    const sts = tm.map(x => status(t, x.m));
    let st = 'dang';
    if (sts.every(s => s === 'xong' || s === 'xong_tre')) st = (t.months || []).length >= 10 ? 'tx' : 'xong';
    else if (sts.some(s => s === 'tre')) st = 'chua';
    if (t.kind === 'ke_khai') { const ps = tm.map(x => (rec(t, x.m) || {}).status || 'chua'); st = ps.every(v => v === 'xong') ? (t.deadline_text === 'Thường xuyên' ? 'tx' : 'xong') : ps.includes('dang') ? 'dang' : 'chua'; }
    const notes = st === 'xong' || st === 'tx' ? [] : tm.map(x => rec(t, x.m)).filter(r => r && r.note).map(r => r.note.trim());
    const last = tm[tm.length - 1];
    return { key: t.id, task_id: t.id, code: t.code, inc: true, title: t.title, owner: dc(t.owner_id), owner_id: t.owner_id,
      time: `${fmt(new Date(tm[0].y, tm[0].m - 1, 1))} - ${fmt(dueDate(t, last.m))}`, st, reason: [...new Set(notes)].join('; '), fix: '' };
  }
  function nextRow({ t, tm }) {
    const last = tm[tm.length - 1];
    return { key: t.id, task_id: t.id, code: t.code, inc: true, title: t.title, owner: dc(t.owner_id), owner_id: t.owner_id,
      start: fmt(new Date(tm[0].y, tm[0].m - 1, 1)), end: fmt(dueDate(t, last.m)), product: t.output || '', collab: t.collaborators || '' };
  }
  // Ghép: dữ liệu tự động từ kế hoạch & tiến độ  ⟵  báo cáo cá nhân của cán bộ (khi lập báo cáo Tổ)  ⟵  bản đã lưu
  function overlay(fresh, saved, keep) {
    const byId = new Map(fresh.map(r => [r.task_id, r]));
    (saved || []).forEach(s => {
      if (s.task_id && byId.has(s.task_id)) Object.assign(byId.get(s.task_id), keep ? Object.fromEntries(keep.map(k => [k, s[k]])) : s);
      else if (!s.task_id) fresh.push(Object.assign({}, s));
    });
    return fresh;
  }
  function buildReport(kind, pkey, id, fresh) {
    const p = R.parse(pkey), n = R.next(p);
    const pick = kind === 'to' ? (t => t.unit_id === id) : (t => t.owner_id === id);
    let done = tasksIn(p, pick).map(doneRow), nxt = tasksIn(n, pick).map(nextRow), props = [];
    const saved = fresh ? null : findReport(kind, pkey, id);
    if (kind === 'to') {
      const mem = (db.reports || []).filter(r => r.kind === 'ca_nhan' && r.pkey === pkey && r.unit_id === id);
      mem.forEach(r => {
        const nm = dc(r.staff_id), d = r.data || {};
        overlay(done.filter(x => x.owner_id === r.staff_id), (d.done || []).filter(x => x.task_id), ['st', 'reason', 'fix', 'title', 'time']);
        overlay(nxt.filter(x => x.owner_id === r.staff_id), (d.next || []).filter(x => x.task_id), ['title', 'start', 'end', 'product']);
        (d.done || []).filter(x => !x.task_id && x.inc !== false).forEach(x => done.push(Object.assign({}, x, { key: 'm' + Math.random().toString(36).slice(2), owner: nm })));
        (d.next || []).filter(x => !x.task_id && x.inc !== false).forEach(x => nxt.push(Object.assign({}, x, { key: 'm' + Math.random().toString(36).slice(2), owner: nm })));
        (d.props || []).filter(x => x.text).forEach(x => props.push({ text: x.text, note: [nm, x.note].filter(Boolean).join(' – ') }));
      });
    }
    const s = staff(kind === 'to' ? null : id);
    const tt = kind === 'to' ? (db.staff.find(x => x.active && x.role === 'to_truong' && x.unit_id === id) || me) : null;
    const base = {
      kind, pkey, id, status: 'nhap', saved: !!saved, updated_at: null,
      date: iso(today()), role: kind === 'to' ? '' : ((s.title || 'Chuyên viên').split(/[–-]/)[0].trim() || 'Chuyên viên'),
      signer: kind === 'to' ? tt.full_name : s.full_name, signer_title: kind === 'to' ? `TỔ TRƯỞNG ${up(C.TEAM_SHORT || 'Tổ CTSV')}` : 'Người báo cáo',
      done, next: nxt, props
    };
    if (saved) {
      const d = saved.data || {};
      overlay(done, d.done); overlay(nxt, d.next);
      Object.assign(base, { status: saved.status, saved: true, updated_at: saved.updated_at, props: d.props || [],
        date: d.date || base.date, signer: d.signer || base.signer, signer_title: d.signer_title || base.signer_title, role: d.role || base.role });
    }
    return base;
  }
  const up = s => String(s || '').toLocaleUpperCase('vi');

  VIEWS['bao-cao'] = function () {
    const tu = teamUnits();
    S.rp = S.rp || { kind: 'ca_nhan', type: '2t', pkey: null, who: me.id, unit: (tu.find(u => u.id === me.unit_id) || tu[0] || {}).id };
    const st = S.rp;
    if (st.kind === 'to' && !tu.length) st.kind = 'ca_nhan';
    const plist = rpPeriods(st.type);
    if (!st.pkey || !plist.some(p => p.key === st.pkey)) st.pkey = rpDefaultPeriod(st.type, plist).key;
    const people = rpStaffList(); if (!people.some(s => s.id === st.who)) st.who = me.id;
    const id = st.kind === 'to' ? st.unit : st.who;
    if (!RP || RP.kind !== st.kind || RP.pkey !== st.pkey || RP.id !== id || RP._v !== S.rpV) { RP = buildReport(st.kind, st.pkey, id); RP._v = S.rpV; }
    const canEdit = Perm.canEditReport(me, st.kind === 'to' ? { kind: 'to', unit_id: id } : { kind: 'ca_nhan', staff_id: id, unit_id: staff(id).unit_id }, db);
    const p = R.parse(st.pkey), n = R.next(p), H = R.headings(st.kind, p), team = st.kind === 'to';
    const dis = canEdit ? '' : 'disabled';
    const ta = (sec, i, k, v, ph, rows) => `<textarea ${dis} rows="${rows || 2}" data-rs="${sec}" data-ri="${i}" data-rk="${k}" placeholder="${esc(ph || '')}">${esc(v || '')}</textarea>`;
    const inp = (sec, i, k, v, ph) => `<input ${dis} type="text" data-rs="${sec}" data-ri="${i}" data-rk="${k}" value="${esc(v || '')}" placeholder="${esc(ph || '')}">`;
    const chk = (sec, i, v) => `<input ${dis} type="checkbox" data-rs="${sec}" data-ri="${i}" data-rk="inc" ${v !== false ? 'checked' : ''} title="Đưa vào báo cáo">`;
    const delB = (sec, i, r) => !r.task_id && canEdit ? `<button class="btn sm ghost" data-rdel="${sec}" data-ri="${i}" title="Xóa dòng">✕</button>` : '';
    const ttl = (sec, i, r) => r.task_id ? `<div class="rp-t"><span class="code">${esc(r.code || '')}</span> ${ta(sec, i, 'title', r.title, '', 2)}</div>` : ta(sec, i, 'title', r.title, 'Nội dung công việc phát sinh…', 2);
    // Theo dõi nộp báo cáo của cán bộ trong Tổ
    let track = '';
    if (team) {
      const mem = db.staff.filter(s => s.active && s.unit_id === id && db.tasks.some(t => t.owner_id === s.id && t.approval === 'da_duyet'));
      track = `<div class="card"><h2>Tình hình nộp báo cáo cá nhân – ${esc(R.short(p))}</h2><div class="rp-track">${mem.map(s => {
        const r = findReport('ca_nhan', st.pkey, s.id); const k = r ? r.status : 'none';
        return `<button class="rp-mem rp-${k}" data-rview="${s.id}"><b>${esc(s.full_name)}</b><small>${r ? RP_ST[r.status] + ' · ' + fmt(new Date(r.updated_at)) : 'Chưa lập'}</small></button>`;
      }).join('')}</div><p class="small muted" style="margin:8px 0 0">Nội dung báo cáo Tổ được tổng hợp tự động từ kế hoạch, tiến độ và báo cáo cá nhân của từng cán bộ; Tổ trưởng rà soát, chỉnh sửa rồi xuất Word.</p></div>`;
    }
    const doneHead = `<tr><th class="c">✓</th><th>#</th><th>Nội dung công việc</th>${team ? '<th>Phụ trách</th>' : ''}<th>Thời gian triển khai</th><th>Kết quả</th><th>Lý do chưa hoàn thành</th><th>Hướng khắc phục</th><th></th></tr>`;
    const doneRows = RP.done.map((r, i) => `<tr class="${r.inc === false ? 'off' : ''}"><td class="c">${chk('done', i, r.inc)}</td><td>${i + 1}</td><td>${ttl('done', i, r)}</td>
      ${team ? `<td>${inp('done', i, 'owner', r.owner)}</td>` : ''}<td>${inp('done', i, 'time', r.time, 'dd/mm/yyyy - dd/mm/yyyy')}</td>
      <td><select ${dis} data-rs="done" data-ri="${i}" data-rk="st" class="rp-st st-${r.st}">${Object.entries(RST).map(([k, v]) => opt(k, v, r.st)).join('')}</select></td>
      <td>${ta('done', i, 'reason', r.reason, r.st === 'xong' || r.st === 'tx' ? '' : 'Nêu lý do…')}</td><td>${ta('done', i, 'fix', r.fix, r.st === 'xong' || r.st === 'tx' ? '' : 'Giải pháp, thời hạn khắc phục…')}</td><td>${delB('done', i, r)}</td></tr>`).join('');
    const nextHead = `<tr><th class="c">✓</th><th>#</th><th>Nội dung công việc</th><th>Thời gian ${team ? 'triển khai' : 'thực hiện'}</th><th>Thời gian hoàn thành</th>${team ? '<th>Cán bộ chủ trì</th><th>Cán bộ phối hợp</th>' : '<th>Dự kiến sản phẩm</th>'}<th></th></tr>`;
    const nextRows = RP.next.map((r, i) => `<tr class="${r.inc === false ? 'off' : ''}"><td class="c">${chk('next', i, r.inc)}</td><td>${i + 1}</td><td>${ttl('next', i, r)}</td>
      <td>${inp('next', i, 'start', r.start)}</td><td>${inp('next', i, 'end', r.end)}</td>
      ${team ? `<td>${inp('next', i, 'owner', r.owner)}</td><td>${ta('next', i, 'collab', r.collab, '', 2)}</td>` : `<td>${ta('next', i, 'product', r.product, 'Sản phẩm dự kiến…', 2)}</td>`}<td>${delB('next', i, r)}</td></tr>`).join('');
    const propRows = RP.props.map((r, i) => `<tr><td>${i + 1}</td><td>${ta('props', i, 'text', r.text, 'Nội dung đề xuất, kiến nghị…', 2)}</td><td>${ta('props', i, 'note', r.note, '', 2)}</td><td>${canEdit ? `<button class="btn sm ghost" data-rdel="props" data-ri="${i}">✕</button>` : ''}</td></tr>`).join('');
    const cnt = k => RP.done.filter(r => r.inc !== false && r.st === k).length;
    const savedInfo = RP.saved ? `${chip(RP.status === 'da_gui' ? 's-xong' : 's-sap_han', RP_ST[RP.status])} <span class="small muted">cập nhật ${RP.updated_at ? fmt(new Date(RP.updated_at)) : ''}</span>` : chip('s-chua', 'Chưa lưu');
    return `<div class="toolbar rp-bar">
        <div class="seg">${[['ca_nhan', '📄 Báo cáo cá nhân']].concat(tu.length ? [['to', '🏫 Báo cáo của Tổ']] : []).map(([k, l]) => `<button class="${st.kind === k ? 'on' : ''}" data-rkind="${k}">${l}</button>`).join('')}</div>
        <select id="rpType">${Object.entries(R.PT).map(([k, v]) => opt(k, 'Kỳ: ' + v.label, st.type)).join('')}</select>
        <select id="rpKey">${plist.map(x => opt(x.key, R.short(x), st.pkey)).join('')}</select>
        ${team ? (tu.length > 1 ? `<select id="rpUnit">${tu.map(u => opt(u.id, u.name, st.unit)).join('')}</select>` : '')
        : (people.length > 1 ? `<select id="rpWho">${people.map(s => opt(s.id, s.full_name, st.who)).join('')}</select>` : '')}
        <span class="grow"></span>${savedInfo}</div>
      ${track}
      <div class="card rp-doc">
        <div class="rp-title"><div class="small muted">${team ? 'BÁO CÁO CỦA TỔ' : 'BÁO CÁO CÁ NHÂN'}${team ? '' : ' · ' + esc(staff(id).full_name)}</div><b>${esc(H.T1)}</b><b>${esc(H.T2)}</b></div>
        <div class="rp-sum">${['xong', 'tx', 'dang', 'chua'].map(k => `<span class="rp-n st-${k}"><b>${cnt(k)}</b>${RST[k]}</span>`).join('')}<span class="rp-n"><b>${RP.next.filter(r => r.inc !== false).length}</b>Việc kỳ tới</span></div>
        <h3>${esc(H.H1)}</h3>
        <div class="scroll rp-scroll"><table class="t rp-tbl"><thead>${doneHead}</thead><tbody>${doneRows || `<tr><td colspan="9" class="empty">Không có đầu việc trong kỳ</td></tr>`}</tbody></table></div>
        ${canEdit ? `<button class="btn sm" data-radd="done">＋ Thêm việc phát sinh</button>` : ''}
        ${KK && !team && id === me.id && R.months(p).some(x => x.y === KK.year && KK.months.includes(x.m)) ? `<button class="btn sm pri" data-act="kkNew">📝 Kê khai việc đã làm ${esc(KK.label)}</button> <span class="small muted">Việc kê khai được tự động đưa vào báo cáo này.</span>` : ''}
        <h3>${esc(H.H2)}</h3>
        <div class="scroll rp-scroll"><table class="t rp-tbl"><thead>${nextHead}</thead><tbody>${nextRows || `<tr><td colspan="8" class="empty">Chưa có đầu việc trong kỳ tới</td></tr>`}</tbody></table></div>
        ${canEdit ? `<button class="btn sm" data-radd="next">＋ Thêm nhiệm vụ</button>` : ''}
        <h3>${team ? esc(H.H3) : 'III. Các đề xuất, kiến nghị'}</h3>
        <div class="scroll rp-scroll"><table class="t rp-tbl"><thead><tr><th>#</th><th>Nội dung đề xuất, kiến nghị</th><th>Ghi chú</th><th></th></tr></thead><tbody>${propRows || '<tr><td colspan="4" class="empty">Chưa có đề xuất</td></tr>'}</tbody></table></div>
        ${canEdit ? `<button class="btn sm" data-radd="props">＋ Thêm đề xuất</button>` : ''}
        <div class="rp-sign">
          <label class="f"><span>Ngày báo cáo</span><input ${dis} type="date" data-rh="date" value="${esc(RP.date)}"></label>
          ${team ? `<label class="f"><span>Chức danh ký</span><input ${dis} type="text" data-rh="signer_title" value="${esc(RP.signer_title)}"></label>` : `<label class="f"><span>Chức danh</span><input ${dis} type="text" data-rh="role" value="${esc(RP.role)}"></label>`}
          <label class="f"><span>Người ký</span><input ${dis} type="text" data-rh="signer" value="${esc(RP.signer)}"></label>
        </div>
      </div>
      <div class="toolbar rp-actions">
        ${canEdit ? `<button class="btn" data-ract="refresh" title="Lập lại từ kế hoạch & tiến độ (bỏ phần chỉnh sửa chưa lưu)">↺ Lập lại từ dữ liệu</button>
        <button class="btn" data-ract="save">💾 Lưu nháp</button>
        <button class="btn pri" data-ract="send">${team ? '✅ Hoàn tất báo cáo Tổ' : '📨 Lưu & gửi Tổ trưởng'}</button>` : `<span class="small muted">Bạn đang xem báo cáo của cán bộ khác (chỉ xem).</span>`}
        <span class="grow"></span>
        <button class="btn pri" data-ract="word">⬇️ Xuất Word theo mẫu</button>
      </div>`;
  };
  VIEWS['bao-cao'].after = function () {
    const v = $('#view'), st = S.rp;
    const re = () => { S.rpV = (S.rpV || 0) + 1; route(); };
    const ch = (sel, fn) => { const el = v.querySelector(sel); if (el) el.onchange = e => { fn(e.target.value); RP = null; route(); }; };
    ch('#rpType', x => { st.type = x; st.pkey = null; }); ch('#rpKey', x => { st.pkey = x; });
    ch('#rpWho', x => { st.who = x; }); ch('#rpUnit', x => { st.unit = x; });
    v.querySelectorAll('[data-rkind]').forEach(b => b.onclick = () => { st.kind = b.dataset.rkind; RP = null; route(); });
    v.querySelectorAll('[data-rview]').forEach(b => b.onclick = () => { st.kind = 'ca_nhan'; st.who = b.dataset.rview; RP = null; route(); });
    const upd = e => {
      const el = e.target; if (!el.dataset.rs && !el.dataset.rh) return;
      if (el.dataset.rh) { RP[el.dataset.rh] = el.value; return; }
      const row = RP[el.dataset.rs][+el.dataset.ri]; const k = el.dataset.rk;
      row[k] = el.type === 'checkbox' ? el.checked : el.value;
      if (k === 'inc') el.closest('tr').classList.toggle('off', !el.checked);
      if (k === 'st') el.className = 'rp-st st-' + el.value;
    };
    v._rpUpd = upd;
    if (!v._rpBound) { v._rpBound = true; const f = e => v._rpUpd && S.view === 'bao-cao' && v._rpUpd(e); v.addEventListener('input', f); v.addEventListener('change', f); }
    v.querySelectorAll('[data-radd]').forEach(b => b.onclick = () => {
      const k = b.dataset.radd, key = 'x' + Math.random().toString(36).slice(2);
      if (k === 'props') RP.props.push({ text: '', note: '' });
      else if (k === 'done') RP.done.push({ key, task_id: null, inc: true, title: '', owner: st.kind === 'to' ? '' : '', time: '', st: 'xong', reason: '', fix: '' });
      else RP.next.push({ key, task_id: null, inc: true, title: '', owner: '', start: '', end: '', product: '', collab: '' });
      route();
    });
    v.querySelectorAll('[data-rdel]').forEach(b => b.onclick = () => { RP[b.dataset.rdel].splice(+b.dataset.ri, 1); route(); });
    v.querySelectorAll('[data-ract]').forEach(b => b.onclick = () => rpAction(b.dataset.ract));
    // nhãn cột cho giao diện điện thoại (bảng chuyển thành thẻ)
    v.querySelectorAll('.rp-tbl').forEach(tb => { const hs = [...tb.querySelectorAll('thead th')].map(h => h.textContent.trim());
      tb.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (hs[i] && hs[i] !== '#') td.dataset.l = hs[i]; })); });
  };
  const rpData = () => ({
    date: RP.date, signer: RP.signer, signer_title: RP.signer_title, role: RP.role,
    done: RP.done.map(r => ({ key: r.key, task_id: r.task_id || null, inc: r.inc !== false, title: r.title, owner: r.owner, time: r.time, st: r.st, reason: r.reason, fix: r.fix })),
    next: RP.next.map(r => ({ key: r.key, task_id: r.task_id || null, inc: r.inc !== false, title: r.title, owner: r.owner, start: r.start, end: r.end, product: r.product, collab: r.collab })),
    props: RP.props.filter(x => (x.text || '').trim()).map(x => ({ text: x.text, note: x.note }))
  });
  async function rpAction(a) {
    const st = S.rp, team = st.kind === 'to';
    if (a === 'refresh') {
      if (!confirm('Lập lại báo cáo từ kế hoạch và tiến độ hiện tại? Phần chỉnh sửa chưa lưu sẽ mất (bản đã lưu không bị xóa cho đến khi bạn bấm Lưu).')) return;
      RP = buildReport(st.kind, st.pkey, RP.id, true); RP._v = S.rpV; return route();
    }
    if (a === 'save' || a === 'send') {
      const status = a === 'send' ? 'da_gui' : (RP.status === 'da_gui' ? 'da_gui' : 'nhap');
      const r = { kind: st.kind, pkey: st.pkey, staff_id: team ? me.id : RP.id, unit_id: team ? RP.id : staff(RP.id).unit_id, status, data: rpData() };
      RP = null;
      return act(() => store.upsertReport(r), a === 'send' ? (team ? 'Đã hoàn tất báo cáo của Tổ' : 'Đã gửi báo cáo cho Tổ trưởng') : 'Đã lưu bản nháp');
    }
    if (a === 'word') {
      const p = R.parse(st.pkey), H = R.headings(st.kind, p);
      const done = RP.done.filter(r => r.inc !== false && (r.title || '').trim()), nxt = RP.next.filter(r => r.inc !== false && (r.title || '').trim());
      const props = RP.props.filter(x => (x.text || '').trim());
      const why = r => { const s = []; if (r.reason) s.push(r.reason.trim()); return s.join(''); };
      const fixL = r => r.fix && r.fix.trim() ? 'Hướng khắc phục: ' + r.fix.trim() : '';
      const slug = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
      try {
        if (team) {
          const a3 = r => r.st === 'chua' || r.st === 'dang' ? [`${RST[r.st]}${why(r) ? ' (' + why(r) + ')' : ''}.`, fixL(r)].filter(Boolean).join('\n') : fixL(r);
          await R.docx('to', Object.assign({}, H, { DATE: R.hueDate(RP.date), SIGN_TITLE: RP.signer_title, SIGN_NAME: RP.signer,
            PROPS: props.length ? props.map((x, i) => `${i + 1}. ${x.text.trim()}${x.note ? ' (' + x.note.trim() + ')' : ''}`).join('\n') : '' }), {
            a: done.map((r, i) => [i + 1, r.title, r.st === 'xong' ? 'X' : r.st === 'tx' ? 'Thường xuyên' : '', a3(r), r.owner]),
            b: nxt.map((r, i) => [i + 1, r.title, r.start, r.end, r.owner, r.collab])
          }, `Bao-cao-${slug(C.TEAM_SHORT || 'To')}-${st.pkey.replace(':', '-')}.docx`);
        } else {
          const a4 = r => r.st === 'chua' || r.st === 'dang' ? [`${RST[r.st]}${why(r) ? ': ' + why(r) : ''}`, fixL(r)].filter(Boolean).join('\n') : fixL(r);
          await R.docx('ca_nhan', Object.assign({}, H, { ROLE: RP.role || 'Chuyên viên', NAME: staff(RP.id).full_name, DATE: R.hueDate(RP.date),
            SIGN: `${RP.signer_title || 'Người báo cáo'}\n\n\n\n${RP.signer || ''}` }), {
            a: done.map(r => ['', r.title, r.time, r.st === 'xong' ? 'x' : r.st === 'tx' ? 'Thường xuyên' : '', a4(r)]),
            b: nxt.map(r => ['', r.title, r.start, r.end, r.product]),
            c: (props.length ? props : [{ text: '' }, { text: '' }]).map((x, i) => [i + 1, x.text, x.note])
          }, `Bao-cao-ca-nhan-${slug(staff(RP.id).full_name)}-${st.pkey.replace(':', '-')}.docx`);
        }
        toast('Đã xuất tệp Word');
      } catch (e) { console.error(e); toast(e.message || String(e), true); }
    }
  }

  // =================== SỰ KIỆN (ủy quyền) ===================
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act, id = el.dataset.id, m = +el.dataset.m || null;
    if (el.tagName === 'SELECT') return;
    e.stopPropagation();
    switch (a) {
      case 'close': closeModal(); break;
      case 'openTask': openTask(id, m, m ? 'prog' : 'info'); break;
      case 'ttab': openTask(id, null, el.dataset.tab); break;
      case 'prog': openProg(id, m); break;
      case 'cell': { const t = db.tasks.find(x => x.id === id); Perm.canUpdateProgress(me, t, db) ? openProg(id, m) : openTask(id, m, 'prog'); break; }
      case 'remind': remindForm(id, m || curMonth()); break;
      case 'newTask': openTaskForm(null, el.dataset.self === '1'); break;
      case 'editTask': { const t0 = db.tasks.find(x => x.id === id); t0 && t0.kind === 'ke_khai' ? kkForm(t0) : openTaskForm(Object.assign({}, t0)); break; }
      case 'kkNew': kkForm(); break;
      case 'kkEdit': { const t0 = db.tasks.find(x => x.id === id); if (t0 && Perm.canEditTask(me, t0, db)) kkForm(t0); else openTask(id, null, 'prog'); break; }
      case 'delTask': if (confirm('Xóa đầu việc này cùng toàn bộ tiến độ?')) { closeModal(); act(() => store.deleteTask(id), 'Đã xóa'); } break;
      case 'approve': { const t = db.tasks.find(x => x.id === id); closeModal();
        act(async () => { await store.upsertTask(Object.assign({}, t, { approval: 'da_duyet', approval_note: null, kpi_weight: +t.kpi_weight || 5 })); await notifyDecision(t, true); }, 'Đã duyệt và thông báo cho cán bộ'); break; }
      case 'reject': rejectForm(id); break;
      case 'propEdit': openTaskForm(JSON.parse(JSON.stringify(db.tasks.find(x => x.id === id)))); break;
      case 'propDel': removeForm(id); break;
      case 'chOk': reviewForm(id, true); break;
      case 'chNo': reviewForm(id, false); break;
      case 'chCancel': if (confirm('Rút lại đề xuất này?')) act(() => store.cancelChange(id), 'Đã rút đề xuất'); break;
      case 'goDuyet': location.hash = me.role === 'can_bo' ? '#/cua-toi' : '#/duyet'; break;
      case 'read': act(() => store.markRead(id)); break;
      case 'goMonth': S.month = m; S.week = 0; if (el.dataset.u) S.f.unit = el.dataset.u; if (el.dataset.lv != null) S.lv = el.dataset.lv; location.hash = '#/thang-tuan'; break;
      case 'goOwner': S.f = { unit: '', owner: id, level: '', kind: '', q: '' }; location.hash = '#/ke-hoach'; break;
      case 'week': S.week = +el.dataset.w; route(); break;
      case 'mPrev': S.month = Math.max(1, (S.month || curMonth()) - 1); S.week = 0; route(); break;
      case 'mNext': S.month = Math.min(12, (S.month || curMonth()) + 1); S.week = 0; route(); break;
      case 'kpiDetail': kpiDetail(id); break;
      case 'dpCell': dpCell(id, m, el.dataset.lv || ''); break;
      case 'setLv': S.lv = el.dataset.lv || ''; route(); break;
      case 'qdK': S.qdK = el.dataset.k; route(); break;
      case 'editStaff': staffForm(id); break;
      case 'editUnit': unitForm(id); break;
      case 'copyYear': copyYear(); break;
      case 'csvPlan': csv(`ke-hoach-${S.year}${S.lv ? '-' + S.lv : ''}.csv`, [['Đơn vị', 'Lĩnh vực', 'Mã CV', 'Đầu việc', 'Chủ trì', 'Loại', 'Mức', 'Tỷ trọng', 'Mã QĐ 3269'].concat(MONTHS.map(m => 'T' + m))]
        .concat(sortTasks(applyF(live())).map(t => [unit(t.unit_id).name, LV[lvOf(t)].label, t.code, t.title, staff(t.owner_id).full_name, KIND[t.kind], t.level, t.kpi_weight, (t.qd_codes || []).join('; ')].concat(MONTHS.map(m => t.months.includes(m) ? ST[status(t, m)] : ''))))); break;
      case 'csvKpi': { const ms = periodMonths(S.kpi); csv(`kpi-${S.kpi}-${S.year}.csv`, [['Cán bộ', 'Đơn vị', 'Lượt đánh giá', 'Đúng hạn', 'Trễ', 'Quá hạn', 'Điểm KPI', 'Xếp loại']]
        .concat(scopeStaff().map(s => { const k = kpiOf(s.id, ms); const g = grade(k.v); return [s.full_name, unit(s.unit_id).name, k.n, k.ok, k.late, k.over, k.v ?? '', g ? g.label : 'Chưa đến kỳ']; }))); break; }
    }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.f) { S.f[el.dataset.f] = el.value; route(); }
    if (el.dataset.actChange === 'dutyUnit') { const d = db.duties.find(x => x.code === el.dataset.code); act(() => store.upsertDuty(Object.assign({}, d, { unit_id: el.value || null })), 'Đã cập nhật'); }
  });
  document.addEventListener('input', e => {
    if (e.target.dataset.f === 'q') { clearTimeout(window._qT); const v = e.target.value; window._qT = setTimeout(() => { S.f.q = v; route(); const i = document.querySelector('[data-f=q]'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 300); }
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  window.addEventListener('hashchange', () => me && route());
  $('#menuBtn').onclick = () => $('#side').classList.toggle('open');
  $('#who').onclick = () => userMenu();
  $('#bell').onclick = () => location.hash = '#/nhac';
  $('#yearSel').onchange = e => { S.year = +e.target.value; S.month = null; route(); };

  // =================== KHỞI ĐỘNG / ĐĂNG NHẬP ===================
  async function reload() {
    db = await store.load(); indexProgress();
    me = store.me();
    if (S._for !== me.id) { S._for = me.id; S.dashUnit = me.role === 'pho_truong_phong' ? ((Perm.managedUnits(me, db)[0] || {}).id || '') : ''; S.f.unit = ''; S.f.owner = ''; }
    const years = [...new Set(db.tasks.map(t => t.year).concat([S.year, C.DEFAULT_YEAR], KK ? [KK.year] : []))].sort();
    $('#yearSel').innerHTML = years.map(y => opt(y, 'Năm ' + y, S.year)).join('');
    $('#who').innerHTML = `<div class="av">${initials(me.full_name)}</div><div class="nm"><b>${esc(me.full_name)}</b><small>${esc(ROLE_LABEL[me.role])}</small></div>`;
    const db2 = $('#demoBar');
    if (store.mode === 'demo') { db2.classList.remove('hidden'); db2.innerHTML = `<b>CHẾ ĐỘ DEMO</b> – dữ liệu chỉ lưu trên trình duyệt này, đăng nhập không cần mật khẩu. ${db.settings.fakeToday ? `Ngày giả lập: <b>${fmt(today())}</b>.` : ''} Xem README để chuyển sang chế độ chính thức (Supabase).`; }
    route();
  }
  function loginShell(panel) {
    const L = $('#login');
    L.innerHTML = `<div class="lg2">
      <div class="lg2-head"><h1>HỆ THỐNG QUẢN LÝ<br>VÀ PHÂN CÔNG NHIỆM VỤ</h1><h2>${esc(C.SCHOOL_NAME.toUpperCase())}</h2></div>
      <div class="lg2-card">
        <img class="lg2-logo" src="img/logo.png" alt="Logo Trường Đại học Sư phạm, Đại học Huế">
        <div class="lg2-t">Tổ Công tác sinh viên</div>
        <div class="lg2-s">${esc(C.DEPT_NAME)}</div>
        <div class="lg2-lv"><span class="chip lvc lv-ctsv">🎓 Công tác sinh viên</span><span class="chip lvc lv-ts">📣 Tuyển sinh</span></div>
        <section class="lg2-panel">${panel}</section>
      </div>
      ${C.FOOTER_HTML || ''}
    </div>`;
  }
  const bigBtn = txt => `<button class="btn cta">${txt} <span>→</span></button>`;
  function loginScreen(msg) {
    $('#app').classList.add('hidden'); const L = $('#login'); L.classList.remove('hidden');
    const note = msg ? `<div class="note lgnote">${msg}</div>` : '';
    if (store.mode === 'demo') {
      const groups = [['Lãnh đạo phụ trách', s => ['truong_phong', 'pho_truong_phong'].includes(s.role)]].concat(store.all.units.map(u => [u.name, s => s.unit_id === u.id && !['truong_phong', 'pho_truong_phong'].includes(s.role)]));
      loginShell(`<span class="pill butter">✦ CHẾ ĐỘ DEMO ✦</span><h2>Xem thử <mark class="hl-butter">hệ thống</mark></h2>${note}
        <div class="lgbox"><label class="f"><span>Đăng nhập với tư cách</span><select id="lu">${groups.map(([g, fn]) => { const ss = store.all.staff.filter(s => s.active && fn(s)); return ss.length ? `<optgroup label="${esc(g)}">${ss.map(s => opt(s.id, `${s.full_name} – ${ROLE_LABEL[s.role]}`)).join('')}</optgroup>` : ''; }).join('')}</select></label>
        <button class="btn cta" id="lgo">VÀO HỆ THỐNG <span>→</span></button></div>
        <p class="lgfoot">Dữ liệu demo lưu trên trình duyệt, không có mật khẩu. Khi chạy trên máy chủ nội bộ, mỗi cán bộ có tài khoản riêng.</p>`);
      $('#lgo').onclick = async () => { await store.login($('#lu').value); boot(); };
    } else if (store.mode === 'local' && store.me() && store.mustChange()) {
      loginShell(`<span class="pill butter">✦ LẦN ĐẦU ĐĂNG NHẬP ✦</span><h2>Đổi mật khẩu <mark class="hl-butter">của bạn</mark></h2>${note}
        <form id="cf" class="lgbox"><p class="small" style="margin-top:0">Xin chào <b>${esc(store.me().full_name)}</b>. Vì lý do an toàn, hãy đặt mật khẩu riêng trước khi sử dụng.</p>
        <label class="f"><span>Mật khẩu hiện tại (mặc định)</span><input type="password" name="old" required autocomplete="current-password"></label>
        <label class="f"><span>Mật khẩu mới (≥ 6 ký tự)</span><input type="password" name="pw" minlength="6" required autocomplete="new-password"></label>
        <label class="f"><span>Nhập lại mật khẩu mới</span><input type="password" name="pw2" minlength="6" required autocomplete="new-password"></label>
        ${bigBtn('LƯU MẬT KHẨU')}</form><p class="lgfoot"><a href="javascript:void 0" id="lout">Đăng xuất</a></p>`);
      $('#cf').onsubmit = async e => { e.preventDefault(); const f = e.target;
        if (f.pw.value !== f.pw2.value) return toast('Hai lần nhập mật khẩu mới không khớp', true);
        try { await store.updatePassword(f.pw.value, f.old.value); toast('Đã đổi mật khẩu'); boot(); } catch (er) { toast(er.message, true); } };
      $('#lout').onclick = async () => { await store.logout(); boot(); };
    } else if (store.mode === 'local') {
      loginShell(`<span class="pill butter">✦ MÁY CHỦ NỘI BỘ ✦</span><h2>Chào mừng <mark class="hl-butter">trở lại</mark></h2>${note}
        <form id="lf" class="lgbox"><label class="f"><span>Tên đăng nhập</span><input type="text" name="user" required autocomplete="username" autocapitalize="none" placeholder="VD: quyennm"></label>
        <label class="f"><span>Mật khẩu</span><input type="password" name="pw" required autocomplete="current-password"></label>
        ${bigBtn('ĐĂNG NHẬP')}</form>
        <p class="lgfoot">Tài khoản do Lãnh đạo phụ trách cấp. Quên mật khẩu: liên hệ Lãnh đạo phụ trách để đặt lại.</p>`);
      $('#lf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await store.login(f.user.value.trim().toLowerCase(), f.pw.value); boot(); } catch (er) { toast(er.message, true); } };
      setTimeout(() => { const i = $('#lf input'); if (i) i.focus(); }, 50);
    } else {
      loginShell(`<span class="pill butter">✦ ĐĂNG NHẬP ✦</span><h2>Chào mừng <mark class="hl-butter">trở lại</mark></h2>${note}
        <form id="lf" class="lgbox"><label class="f"><span>Email</span><input type="email" name="email" required autocomplete="username"></label>
        <label class="f"><span>Mật khẩu</span><input type="password" name="pw" required autocomplete="current-password"></label>
        ${bigBtn('ĐĂNG NHẬP')}</form>
        <p class="lgfoot"><a href="javascript:void 0" id="lreg">Đăng ký tài khoản lần đầu</a> · <a href="javascript:void 0" id="lfg">Quên mật khẩu</a><br>Chỉ đăng ký bằng email đã được Lãnh đạo phụ trách khai báo trong danh sách cán bộ.</p>`);
      $('#lf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await store.login(f.email.value.trim(), f.pw.value); boot(); } catch (er) { toast(er.message, true); } };
      $('#lreg').onclick = () => {
        loginShell(`<span class="pill butter">✦ ĐĂNG KÝ ✦</span><h2>Tạo tài khoản <mark class="hl-butter">lần đầu</mark></h2>
          <form id="rf" class="lgbox"><label class="f"><span>Họ và tên</span><input type="text" name="name" required></label><label class="f"><span>Email (đã được khai báo)</span><input type="email" name="email" required></label>
          <label class="f"><span>Mật khẩu (≥ 8 ký tự)</span><input type="password" name="pw" minlength="8" required></label>${bigBtn('ĐĂNG KÝ')}</form><p class="lgfoot"><a href="">← Quay lại đăng nhập</a></p>`);
        $('#rf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await store.signup(f.email.value.trim(), f.pw.value, f.name.value.trim()); loginScreen('Đã đăng ký. Vui lòng mở email để xác nhận, sau đó đăng nhập.'); } catch (er) { toast(er.message, true); } };
      };
      $('#lfg').onclick = async () => { const em = prompt('Nhập email để nhận liên kết đặt lại mật khẩu:'); if (em) { try { await store.resetPassword(em.trim()); toast('Đã gửi email đặt lại mật khẩu'); } catch (er) { toast(er.message, true); } } };
    }
  }
  async function boot() {
    try {
      if (!store) {
        store = C.SUPABASE_URL ? new CloudStore(C) : (await LocalStore.detect()) ? new LocalStore() : (C.ALLOW_DEMO === false ? null : new DemoStore());
        if (!store) {
          loginShell(`<span class="pill butter">✦ CHƯA KẾT NỐI DỮ LIỆU ✦</span><h2>Hệ thống <mark class="hl-butter">đang được cài đặt</mark></h2>
            <div class="note lgnote">Bản web chưa được kết nối máy chủ dữ liệu (Supabase). Quản trị viên điền <b>SUPABASE_URL</b> và <b>SUPABASE_ANON_KEY</b> trong <code>js/config.js</code> theo hướng dẫn ở README.</div>`);
          $('#login').classList.remove('hidden'); return;
        }
        await store.init();
        if (store.mode === 'cloud') store.sb.auth.onAuthStateChange(async ev => {
          if (ev === 'PASSWORD_RECOVERY') { const pw = prompt('Nhập mật khẩu mới (≥ 8 ký tự):'); if (pw && pw.length >= 8) { try { await store.updatePassword(pw); toast('Đã đặt lại mật khẩu'); } catch (er) { toast(er.message, true); } } }
        });
      }
      $('#orgName').textContent = C.SCHOOL_NAME;
      if (store.mode === 'cloud' && store.pendingAccount && store.pendingAccount()) { await store.logout(); return loginScreen('Tài khoản của bạn đang <b>chờ Lãnh đạo phụ trách kích hoạt</b> (email chưa có trong danh sách cán bộ).'); }
      me = store.me();
      if (!me || (store.mode === 'local' && store.mustChange())) return loginScreen();
      $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
      await reload();
    } catch (e) { console.error(e); toast('Lỗi khởi động: ' + (e.message || e), true); }
  }
  boot();
})();
