// =====================================================================
//  ỨNG DỤNG QUẢN LÝ CÔNG VIỆC & KPI – PHÒNG ĐÀO TẠO VÀ CÔNG TÁC SINH VIÊN
// =====================================================================
(function () {
  const C = window.APP_CONFIG;
  const { Perm, ROLE_LABEL, DemoStore, CloudStore } = window.KPI;
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DAY = 86400000;
  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const ST = {
    xong: 'Hoàn thành', xong_tre: 'Hoàn thành trễ', dang: 'Đang thực hiện', tre: 'Quá hạn', sap_han: 'Sắp đến hạn', chua: 'Chưa đến hạn'
  };
  const KIND = { dinh_ky: 'Định kỳ', dot_xuat: 'Đột xuất', giao_viec: 'Giao việc' };
  const APPR = { cho_duyet: 'Chờ duyệt', da_duyet: 'Đã duyệt', tu_choi: 'Từ chối' };
  const LEVEL = { 1: 'Mức 1 – Rất quan trọng', 2: 'Mức 2 – Quan trọng', 3: 'Mức 3 – Thường xuyên' };

  let store, db, me;
  const S = { year: C.DEFAULT_YEAR, f: { unit: '', owner: '', level: '', kind: '', q: '' }, month: null, week: 0, kpi: 'y', qdK: '', qdGap: false, dashUnit: '' };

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
  const live = () => db.tasks.filter(t => t.year === S.year && t.approval === 'da_duyet');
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
    (tasks || live()).filter(t => t.owner_id === staffId).forEach(t => {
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
  const unreadForMe = () => db.reminders.filter(r => r.to_id === me.id && !r.is_read);

  // ---------------- điều hướng ----------------
  const NAV = [
    ['tong-quan', '📊', 'Tổng quan', () => me.role !== 'can_bo'],
    ['dieu-phoi', '🧭', 'Điều phối nhân sự', () => isLeader()],
    ['ke-hoach', '🗓️', 'Kế hoạch 12 tháng', () => true],
    ['thang-tuan', '📅', 'Theo tháng / tuần', () => true],
    ['cua-toi', '✅', 'Việc của tôi', () => true],
    ['duyet', '📝', 'Giao việc & duyệt', () => me.role !== 'can_bo'],
    ['kpi', '🏆', 'Đánh giá KPI', () => true],
    ['qd', '📘', 'Đối chiếu QĐ 3269', () => true],
    ['nhac', '🔔', 'Nhắc việc', () => true],
    ['can-bo', '👥', 'Cán bộ & đơn vị', () => Perm.canManageStaff(me)],
    ['huong-dan', '❓', 'Hướng dẫn & quy tắc', () => true],
  ];
  const VIEWS = {};
  function route() {
    let v = (location.hash || '').replace('#/', '');
    const ok = NAV.find(n => n[0] === v && n[3]());
    if (!ok) v = me.role === 'can_bo' ? 'cua-toi' : 'tong-quan';
    S.view = v;
    const n = NAV.find(x => x[0] === v);
    $('#title').textContent = n[2];
    const pend = pendingForMe().length, unread = unreadForMe().length;
    $('#nav').innerHTML = NAV.filter(x => x[3]()).map(x => {
      const b = x[0] === 'duyet' && pend ? `<span class="badge">${pend}</span>` : x[0] === 'nhac' && unread ? `<span class="badge">${unread}</span>` : '';
      return `<a href="#/${x[0]}" class="${x[0] === v ? 'on' : ''}"><span class="ic">${x[1]}</span>${x[2]}${b}</a>`;
    }).join('');
    const bn = $('#bellN'); bn.textContent = unread; bn.classList.toggle('hidden', !unread);
    $('#side').classList.remove('open');
    $('#view').innerHTML = VIEWS[v]();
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
    // heat
    const heat = showUnits.map(u => {
      const ut = tasks.filter(t => t.unit_id === u.id);
      return `<tr><td class="b">${esc(u.name)}<div class="small muted">${esc(staff(u.leader_id).full_name)}</div></td>${MONTHS.map(m => {
        const a = ut.filter(t => t.months.includes(m)); if (!a.length) return '<td class="h muted">–</td>';
        const d = a.filter(t => ['xong', 'xong_tre'].includes(status(t, m))).length, o = a.filter(t => status(t, m) === 'tre').length;
        const past = dueDate({ year: S.year, due_day: 31 }, m) < td;
        const pct = Math.round(d / a.length * 100);
        const bg = o ? (o / a.length > .3 ? '#F8C9C9' : '#FCE3C6') : pct === 100 ? '#C9EEDB' : past ? '#FFF1C9' : '#E8EEF7';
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
        ${us.length > 1 ? `<select id="dashUnit"><option value="">Toàn Phòng (${us.length} đơn vị)</option>${us.map(u => opt(u.id, u.name + (Perm.manages(me, u.id, db) && me.role !== 'truong_phong' ? ' ★ mảng tôi phụ trách' : ''), S.dashUnit)).join('')}</select>` : `<b>${esc((us[0] || {}).name || '')}</b>`}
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
      <div class="card"><h2>Bức tranh 12 tháng theo đơn vị <span class="sp"></span><span class="small muted">Số đầu việc · % hoàn thành — bấm vào ô để xem chi tiết</span></h2>
        <div class="scroll" style="max-height:none"><table class="t heat"><thead><tr><th>Đơn vị</th>${MONTHS.map(m => `<th style="text-align:center">T${m}</th>`).join('')}</tr></thead><tbody>${heat || `<tr><td colspan="13" class="empty">Chưa có dữ liệu</td></tr>`}</tbody></table></div>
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
          • Ô màu <b style="color:#b42318">đỏ/cam</b>: tháng có việc quá hạn. Ô <b style="color:#13693f">xanh lá</b>: hoàn thành 100%.<br>
          • Bấm <b>Nhắc</b> để gửi lời nhắc tới cán bộ chủ trì (hiện ở mục 🔔 của cán bộ).<br>
          • Điểm KPI lũy kế chỉ tính các tháng đã đến hạn hoặc đã hoàn thành. Xem <a href="#/huong-dan">Quy tắc tính điểm</a>.<br>
          • Ngày tham chiếu: <b>${fmt(today())}</b>${db.settings && db.settings.fakeToday ? ' (ngày giả lập – chế độ demo)' : ''}.</div></div>
      </div>
      <div class="card"><h2>Tiến độ theo cán bộ – tháng ${M}</h2>
        <table class="t resp"><thead><tr><th>Cán bộ</th><th>Đơn vị</th><th>Số việc/năm</th><th>Việc tháng ${M}</th><th>Hoàn thành</th><th>Quá hạn</th><th>KPI lũy kế</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="7" class="empty">Chưa có cán bộ</td></tr>'}</tbody></table></div>`;
  };
  VIEWS['tong-quan'].after = () => {
    const du = $('#dashUnit'); if (du) du.onchange = e => { S.dashUnit = e.target.value; route(); };
    $('#dashMonth').onchange = e => { S.month = +e.target.value; route(); };
  };

  // =================== ĐIỀU PHỐI NHÂN SỰ ===================
  VIEWS['dieu-phoi'] = function () {
    const cm = curMonth(); const all = live();
    const us = db.units.filter(u => !S.dpUnit || u.id === S.dpUnit);
    const load = n => n === 0 ? '#F2F4F7' : n <= 2 ? '#E1F0E8' : n <= 4 ? '#BFE3CF' : n <= 6 ? '#FCE3C6' : '#F8C9C9';
    const rows = us.map(u => {
      const ss = db.staff.filter(s => s.active && s.unit_id === u.id && s.role !== 'cho_kich_hoat' && (!Perm.isLeader(s) || all.some(t => t.owner_id === s.id))).sort((a, b) => a.full_name.localeCompare(b.full_name));
      const mine = Perm.manages(me, u.id, db);
      const head = `<tr class="grp"><td colspan="17">${esc(u.name)} <span class="small muted" style="font-weight:400">· ${esc(staff(u.leader_id).full_name)} phụ trách ${mine ? '· <b>mảng của tôi</b>' : '· chỉ xem'}</span></td></tr>`;
      if (!ss.length) return head + `<tr><td colspan="17" class="muted small">Chưa cập nhật cán bộ / kế hoạch của đơn vị</td></tr>`;
      return head + ss.map(s => {
        const ts = all.filter(t => t.owner_id === s.id);
        const w = ts.filter(t => t.kind === 'dinh_ky').reduce((a, t) => a + (+t.kpi_weight || 0), 0);
        const k = kpiOf(s.id, MONTHS);
        const cells = MONTHS.map(m => { const a = ts.filter(t => t.months.includes(m)); const o = a.filter(t => status(t, m) === 'tre').length;
          return `<td class="m ${m === cm ? 'cur' : ''}" style="text-align:center;background:${load(a.length)};cursor:${a.length ? 'pointer' : 'default'}" ${a.length ? `data-act="dpCell" data-id="${s.id}" data-m="${m}"` : ''} title="${esc(s.full_name)} – T${m}: ${a.length} việc${o ? ', ' + o + ' quá hạn' : ''}">${a.length || ''}${o ? `<sup style="color:#b42318;font-weight:700"> ${o}</sup>` : ''}</td>`; }).join('');
        const other = ts.filter(t => t.unit_id !== s.unit_id).length;
        return `<tr><td class="sticky1"><b>${esc(s.full_name)}</b><div class="small muted">${esc(ROLE_LABEL[s.role])}${other ? ` · ${other} việc điều phối từ đơn vị khác` : ''}</div></td>
          <td style="text-align:center">${ts.length || '<span class="small muted">Chưa có KH</span>'}</td>${cells}
          <td style="text-align:center">${ts.length ? (w === 100 ? w + '%' : `<span class="chip s-tre">${w}%</span>`) : ''}</td><td class="nowrap">${k.v == null ? '–' : k.v} ${k.v == null ? '' : gradeHtml(k.v)}</td></tr>`;
      }).join('');
    }).join('');
    return `<div class="toolbar"><select id="dpUnit"><option value="">Toàn Phòng</option>${db.units.map(u => opt(u.id, u.name, S.dpUnit)).join('')}</select>
        <span class="grow"></span><div class="legend"><span><i style="background:#F2F4F7"></i>0 việc</span><span><i style="background:#E1F0E8"></i>1–2</span><span><i style="background:#BFE3CF"></i>3–4</span><span><i style="background:#FCE3C6"></i>5–6</span><span><i style="background:#F8C9C9"></i>≥7 việc/tháng</span><span><sup style="color:#b42318;font-weight:700">n</sup> số việc quá hạn</span></div>
        <button class="btn pri" data-act="newTask">＋ Giao việc</button></div>
      <div class="card"><h2>Tải công việc theo cán bộ × tháng – năm ${S.year}</h2>
      <div class="scroll"><table class="t plan"><thead><tr><th class="sticky1">Cán bộ</th><th>Việc/năm</th>${MONTHS.map(m => `<th class="m ${m === cm ? 'cur' : ''}">T${m}</th>`).join('')}<th>Tỷ trọng ĐK</th><th>KPI lũy kế</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="small muted">Bấm vào ô để xem danh sách việc của cán bộ trong tháng. Lãnh đạo xem được toàn Phòng để điều phối; chỉ giao, duyệt, chấm điểm trong mảng mình phụ trách. Khi cần huy động cán bộ đơn vị khác, chọn ở nhóm "Điều phối từ đơn vị khác" trong form Giao việc (nên trao đổi trước với lãnh đạo phụ trách đơn vị đó).</p></div>`;
  };
  VIEWS['dieu-phoi'].after = () => { $('#dpUnit').onchange = e => { S.dpUnit = e.target.value; route(); }; };
  function dpCell(id, m) {
    const ts = live().filter(t => t.owner_id === id && t.months.includes(m));
    modal(`${esc(staff(id).full_name)} – tháng ${m}/${S.year}`, `<div class="list">${ts.map(t => `<div class="it" data-act="openTask" data-id="${t.id}" data-m="${m}"><span class="code">${esc(t.code || '')}</span><div class="bd"><div class="tt">${esc(t.title)}</div><div class="small muted">${esc(unit(t.unit_id).code)} · hạn ${fmt(dueDate(t, m))} · tỷ trọng ${t.kpi_weight || 0}%</div></div>${stChip(status(t, m))}</div>`).join('')}</div>`);
  }

  // =================== KẾ HOẠCH 12 THÁNG ===================
  VIEWS['ke-hoach'] = function () {
    const list = sortTasks(applyF(live()));
    const cm = curMonth(); let lastU = null, lastO = null;
    const rows = list.map(t => {
      let g = '';
      if (t.unit_id !== lastU) { g += `<tr class="grp"><td colspan="16">${esc(unit(t.unit_id).name)}</td></tr>`; lastU = t.unit_id; lastO = null; }
      if (t.owner_id !== lastO && me.role !== 'can_bo') { const s = staff(t.owner_id); const w = list.filter(x => x.owner_id === t.owner_id && x.kind === 'dinh_ky').reduce((a, x) => a + (+x.kpi_weight || 0), 0); g += `<tr><td colspan="16" class="small" style="background:#FAFBFD"><b>${esc(s.full_name)}</b> <span class="muted">· ${list.filter(x => x.owner_id === t.owner_id).length} việc · tổng tỷ trọng định kỳ ${w}%</span></td></tr>`; lastO = t.owner_id; }
      return g + `<tr><td class="sticky1" style="min-width:220px;max-width:340px"><span class="code">${esc(t.code || '')}</span> <a href="javascript:void 0" data-act="openTask" data-id="${t.id}">${esc(t.title)}</a>
        <div class="small muted">${chip('lv' + t.level, 'M' + t.level)} ${t.kind !== 'dinh_ky' ? chip('k-' + t.kind, KIND[t.kind]) : ''} ${+t.kpi_weight ? t.kpi_weight + '%' : ''}</div></td>
        <td class="small">${esc(staff(t.owner_id).full_name)}</td>
        ${MONTHS.map(m => t.months.includes(m) ? `<td class="m ${m === cm ? 'cur' : ''}" title="T${m}: ${ST[status(t, m)]} – hạn ${fmt(dueDate(t, m))}" data-act="cell" data-id="${t.id}" data-m="${m}" style="cursor:pointer"><span class="c-${status(t, m)}"></span></td>` : `<td class="m ${m === cm ? 'cur' : ''}"></td>`).join('')}
        <td class="small nowrap">${esc((t.qd_codes || []).slice(0, 2).join(', '))}</td></tr>`;
    }).join('');
    const tot = MONTHS.map(m => list.filter(t => t.months.includes(m)).length);
    return filterBar(`<button class="btn" data-act="csvPlan">⬇ Xuất CSV</button>${me.role !== 'can_bo' ? `<button class="btn pri" data-act="newTask">＋ ${isLeader() ? 'Giao việc' : 'Đề xuất'}</button>` : ''}`) +
      `<div class="card"><h2>Kế hoạch năm ${S.year} – ${list.length} đầu việc <span class="sp"></span>${legend()}</h2>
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
    const k = kpiOf(me.id, MONTHS);
    const item = (t, m) => { const s = status(t, m), r = rec(t, m); return `<div class="it" data-act="openTask" data-id="${t.id}" data-m="${m}">
      <span class="code">${esc(t.code || '')}</span><div class="bd"><div class="tt">${esc(t.title)}</div>
      <div class="small muted">Tháng ${m} · hạn ${fmt(dueDate(t, m))} · ${r ? r.percent : 0}% ${r && r.evidence_url ? '· có minh chứng' : ''}</div></div>
      ${stChip(s)}<button class="btn sm pri" data-act="prog" data-id="${t.id}" data-m="${m}">Cập nhật</button></div>`; };
    return `<div class="toolbar"><span class="b">${esc(me.full_name)}</span><span class="muted">· ${esc(unit(me.unit_id).name)}</span><span class="grow"></span>
        <button class="btn pri" data-act="newTask" data-self="1">＋ ${isLeader() ? 'Thêm việc' : 'Đề xuất việc đột xuất'}</button></div>
      <div class="stats">
        <div class="stat"><div class="l">Việc trong năm</div><div class="v">${ok.length}</div></div>
        <div class="stat"><div class="l">Việc tháng ${M}</div><div class="v">${now.length}</div></div>
        <div class="stat ok"><div class="l">Đã xong tháng ${M}</div><div class="v">${now.filter(t => ['xong', 'xong_tre'].includes(status(t, M))).length}</div></div>
        <div class="stat late"><div class="l">Quá hạn (các tháng)</div><div class="v">${over.length + now.filter(t => status(t, M) === 'tre').length}</div></div>
        <div class="stat"><div class="l">Đề xuất chờ duyệt</div><div class="v">${props.filter(t => t.approval === 'cho_duyet').length}</div></div>
        <div class="stat" onclick="location.hash='#/kpi'"><div class="l">KPI lũy kế</div><div class="v">${k.v == null ? '–' : k.v}</div>${gradeHtml(k.v)}</div>
      </div>
      <div class="grid g2">
        <div class="card"><h2>Việc tháng ${M}/${S.year}</h2><div class="list">${now.map(t => item(t, M)).join('') || '<div class="empty">Không có việc trong tháng</div>'}</div></div>
        <div class="card"><h2>⚠️ Việc quá hạn các tháng trước</h2><div class="list">${over.map(([t, m]) => item(t, m)).join('') || '<div class="empty">Không có việc quá hạn 🎉</div>'}</div></div>
      </div>
      <div class="card"><h2>Đề xuất của tôi</h2>${props.length ? `<table class="t resp"><thead><tr><th>Việc</th><th>Đơn vị</th><th>Trạng thái</th><th>Ghi chú duyệt</th></tr></thead><tbody>${props.map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Việc">${esc(t.title)}</td><td data-l="Đơn vị">${esc(unit(t.unit_id).code)}</td><td data-l="Trạng thái">${chip('a-' + t.approval, APPR[t.approval])}</td><td data-l="Ghi chú">${esc(t.approval_note || '')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Chưa có đề xuất</div>'}</div>
      <div class="card"><h2>Toàn bộ việc được giao năm ${S.year}</h2>
        <table class="t resp"><thead><tr><th>Mã</th><th>Đầu việc</th><th>Các tháng</th><th>Tỷ trọng</th><th>Mã QĐ 3269</th></tr></thead>
        <tbody>${sortTasks(ok).map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Mã" class="code">${esc(t.code || '')}</td><td data-l="Đầu việc">${esc(t.title)}</td><td data-l="Tháng">${t.months.length === 12 ? 'Cả năm' : t.months.map(m => 'T' + m).join(', ')}</td><td data-l="Tỷ trọng">${t.kpi_weight || 0}%</td><td data-l="QĐ">${esc((t.qd_codes || []).join(', '))}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Chưa có việc</td></tr>'}</tbody></table></div>`;
  };

  // =================== GIAO VIỆC & DUYỆT ===================
  VIEWS['duyet'] = function () {
    const pend = pendingForMe();
    const mineUnits = Perm.managedUnits(me, db);
    const proposals = db.tasks.filter(t => t.year === S.year && t.approval !== 'da_duyet' && !Perm.canApprove(me, t, db) && (t.created_by === me.id || Perm.seesUnit(me, t.unit_id, db)));
    const weights = mineUnits.length ? db.staff.filter(s => s.active && mineUnits.some(u => u.id === s.unit_id)).map(s => {
      const w = live().filter(t => t.owner_id === s.id && t.kind === 'dinh_ky').reduce((a, t) => a + (+t.kpi_weight || 0), 0);
      const n = live().filter(t => t.owner_id === s.id).length;
      return `<tr><td data-l="Cán bộ">${esc(s.full_name)}</td><td data-l="Đơn vị">${esc(unit(s.unit_id).code)}</td><td data-l="Số việc">${n}</td><td data-l="Tổng tỷ trọng định kỳ">${w === 100 ? `<span class="chip s-xong">${w}%</span>` : `<span class="chip s-tre">${w}%</span>`}</td></tr>`;
    }).join('') : '';
    const pRow = t => `<div class="it"><div class="bd" data-act="openTask" data-id="${t.id}"><div class="tt">${chip('k-' + t.kind, KIND[t.kind])} ${esc(t.title)}</div>
        <div class="small muted">${esc(unit(t.unit_id).name)} · Chủ trì: ${esc(staff(t.owner_id).full_name)} · Người đề xuất: ${esc(staff(t.created_by).full_name)} · ${t.months.map(m => 'T' + m).join(', ')} · Mã QĐ: ${esc((t.qd_codes || []).join(', ') || '—')}</div>
        ${t.description ? `<div class="small" style="margin-top:4px">${esc(t.description).slice(0, 220)}</div>` : ''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ok" data-act="approve" data-id="${t.id}">Duyệt</button><button class="btn sm" data-act="editTask" data-id="${t.id}">Sửa</button><button class="btn sm danger" data-act="reject" data-id="${t.id}">Từ chối</button></div></div>`;
    return `<div class="toolbar"><span class="grow"></span><button class="btn pri" data-act="newTask">＋ ${isLeader() ? 'Giao việc mới' : 'Đề xuất giao việc'}</button></div>
      ${isLeader() ? `<div class="card"><h2>Chờ tôi duyệt <span class="chip a-cho_duyet">${pend.length}</span></h2><div class="list">${pend.map(pRow).join('') || '<div class="empty">Không có đề xuất chờ duyệt</div>'}</div></div>` : `<div class="note" style="margin-bottom:16px">Tổ trưởng tham mưu, đề xuất giao việc cho cán bộ trong Tổ; đề xuất được gửi tới Phó Trưởng phòng phụ trách để duyệt. Tổ trưởng có thể theo dõi tiến độ và gửi nhắc việc cho cán bộ trong Tổ.</div>`}
      <div class="card"><h2>Đề xuất đang theo dõi</h2>${proposals.length ? `<table class="t resp"><thead><tr><th>Việc</th><th>Chủ trì</th><th>Người đề xuất</th><th>Trạng thái</th><th>Ghi chú</th></tr></thead><tbody>${proposals.map(t => `<tr class="clk" data-act="openTask" data-id="${t.id}"><td data-l="Việc">${esc(t.title)}</td><td data-l="Chủ trì">${esc(staff(t.owner_id).full_name)}</td><td data-l="Đề xuất">${esc(staff(t.created_by).full_name)}</td><td data-l="Trạng thái">${chip('a-' + t.approval, APPR[t.approval])}</td><td data-l="Ghi chú">${esc(t.approval_note || '')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Không có</div>'}</div>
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
    const row = (r, sent) => `<div class="it" ${r.task_id ? `data-act="openTask" data-id="${r.task_id}"` : ''}><div class="av">${initials(staff(sent ? r.to_id : r.from_id).full_name)}</div>
      <div class="bd"><div class="tt">${sent ? 'Gửi ' : 'Từ '}${esc(staff(sent ? r.to_id : r.from_id).full_name)} · <span class="small muted">${new Date(r.created_at).toLocaleString('vi-VN')}</span></div>
      <div>${esc(r.message)}</div><div class="small muted">Việc: ${esc(tk(r.task_id).code || '')} ${esc(tk(r.task_id).title)}</div></div>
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
      <table class="t resp"><thead><tr><th>Họ và tên</th><th>Chức danh</th><th>Vai trò</th><th>Đơn vị</th><th>Email đăng nhập</th><th>Tài khoản</th><th></th></tr></thead>
      <tbody>${st.map(s => `<tr><td data-l="Họ tên"><b>${esc(s.full_name)}</b>${s.active ? '' : ' <span class="chip">Ngừng</span>'}</td><td data-l="Chức danh">${esc(s.title || '')}</td><td data-l="Vai trò">${esc(ROLE_LABEL[s.role])}</td>
        <td data-l="Đơn vị">${esc(s.unit_id ? unit(s.unit_id).code : '—')}</td><td data-l="Email">${esc(s.email || '')}${!s.email && store.mode === 'cloud' ? '<span class="chip s-tre">Chưa có email</span>' : ''}</td>
        <td data-l="Tài khoản">${store.mode === 'cloud' ? (s.auth_id ? chip('s-xong', 'Đã đăng ký') : chip('s-chua', 'Chưa đăng ký')) : '<span class="muted small">demo</span>'}</td>
        <td><button class="btn sm" data-act="editStaff" data-id="${s.id}">Sửa</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Đơn vị & lãnh đạo phụ trách <span class="sp"></span><button class="btn sm" data-act="editUnit">＋ Thêm đơn vị</button></h2>
      <table class="t resp"><thead><tr><th>Mã</th><th>Tên đơn vị</th><th>Lãnh đạo phụ trách (duyệt & giám sát)</th><th>Số cán bộ</th><th></th></tr></thead>
      <tbody>${db.units.map(u => `<tr><td data-l="Mã" class="code">${esc(u.code)}</td><td data-l="Tên">${esc(u.name)}</td><td data-l="Phụ trách">${esc(staff(u.leader_id).full_name)}</td><td data-l="Cán bộ">${db.staff.filter(s => s.unit_id === u.id).length}</td><td><button class="btn sm" data-act="editUnit" data-id="${u.id}">Sửa</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Kế hoạch năm mới</h2><p class="small muted">Sao chép toàn bộ đầu việc định kỳ đã duyệt của một năm sang năm tiếp theo (không sao chép tiến độ). Các năm đang có dữ liệu: ${years.join(', ') || '—'}.</p>
        <div class="toolbar"><select id="cpFrom">${years.map(y => opt(y, 'Từ năm ' + y, S.year)).join('')}</select><button class="btn pri" data-act="copyYear">Tạo kế hoạch năm kế tiếp</button></div></div>`;
  };

  // =================== HƯỚNG DẪN ===================
  VIEWS['huong-dan'] = function () {
    return `<div class="card"><h2>Quy tắc tính điểm KPI</h2><div class="note">
      1. Mỗi đầu việc được giao cho <b>một cán bộ chủ trì</b>, có danh sách <b>tháng thực hiện</b> và <b>ngày hạn trong tháng</b>.<br>
      2. Điểm một đầu việc trong một tháng: Hoàn thành đúng hạn = <b>${C.SCORE.ON_TIME}</b>; hoàn thành sau hạn = <b>${C.SCORE.LATE}</b>; quá hạn chưa xong = <b>% tiến độ × ${C.SCORE.OVERDUE_FACTOR}</b>; tháng chưa đến hạn và chưa xong thì <b>chưa tính</b>.<br>
      3. Lãnh đạo quản lý đơn vị có thể <b>chấm điểm đánh giá</b> (0–100) thay thế điểm tự động, kèm nhận xét chất lượng.<br>
      4. Điểm KPI của cán bộ trong kỳ = trung bình có trọng số (theo tỷ trọng KPI của từng đầu việc) của các lượt đã tính điểm.<br>
      5. Xếp loại: ${C.GRADES.map(g => `<span class="grade ${g.cls}">${g.short}</span> ${esc(g.label)} (≥ ${g.min})`).join('; ')}.<br>
      <span class="muted">Có thể điều chỉnh các mức điểm và ngưỡng trong file js/config.js.</span></div></div>
      <div class="card"><h2>Phân quyền</h2><table class="t resp"><thead><tr><th>Vai trò</th><th>Xem</th><th>Giao việc / duyệt</th><th>Cập nhật tiến độ</th><th>Chấm điểm</th><th>Nhắc việc</th></tr></thead><tbody>
      <tr><td data-l="Vai trò"><b>Trưởng phòng</b></td><td data-l="Xem">Toàn Phòng</td><td data-l="Giao/duyệt">Toàn Phòng; quản lý cán bộ, đơn vị</td><td data-l="Tiến độ">Có</td><td data-l="Chấm điểm">Có</td><td data-l="Nhắc">Có</td></tr>
      <tr><td data-l="Vai trò"><b>Phó Trưởng phòng</b></td><td data-l="Xem">Đơn vị mình phụ trách</td><td data-l="Giao/duyệt">Đơn vị phụ trách</td><td data-l="Tiến độ">Có</td><td data-l="Chấm điểm">Có</td><td data-l="Nhắc">Có</td></tr>
      <tr><td data-l="Vai trò"><b>Tổ trưởng</b></td><td data-l="Xem">Toàn Tổ</td><td data-l="Giao/duyệt">Đề xuất (chờ Phó TP duyệt)</td><td data-l="Tiến độ">Việc của mình</td><td data-l="Chấm điểm">Không</td><td data-l="Nhắc">Cán bộ trong Tổ</td></tr>
      <tr><td data-l="Vai trò"><b>Cán bộ</b></td><td data-l="Xem">Việc của mình</td><td data-l="Giao/duyệt">Đề xuất việc đột xuất (chờ duyệt)</td><td data-l="Tiến độ">Việc của mình</td><td data-l="Chấm điểm">Không</td><td data-l="Nhắc">Không</td></tr>
      </tbody></table></div>
      <div class="card"><h2>Quy trình</h2><div class="note">
      • <b>Đầu năm:</b> Trưởng phòng tạo kế hoạch năm (mục Cán bộ & đơn vị → Kế hoạch năm mới); Phó TP rà soát, giao việc và tỷ trọng (tổng định kỳ = 100%/người).<br>
      • <b>Hằng tháng/tuần:</b> Cán bộ cập nhật trạng thái, % tiến độ, ngày hoàn thành và link minh chứng (Google Drive, văn bản…).<br>
      • <b>Việc phát sinh:</b> Cán bộ/Tổ trưởng bấm "Đề xuất việc" → Phó TP phụ trách duyệt/từ chối/sửa.<br>
      • <b>Giám sát:</b> Lãnh đạo xem Tổng quan, bấm "Nhắc" với việc quá hạn/sắp đến hạn; chấm điểm chất lượng ở từng tháng của đầu việc.<br>
      • <b>Cuối kỳ:</b> Xuất bảng KPI (CSV) phục vụ đánh giá, xếp loại viên chức.</div></div>`;
  };

  // =================== MODAL: CHI TIẾT CÔNG VIỆC ===================
  function openTask(id, focusMonth, tab = 'info') {
    const t = db.tasks.find(x => x.id === id); if (!t) return;
    const tabs = [['info', 'Thông tin'], ['prog', 'Tiến độ 12 tháng'], ['rem', 'Nhắc việc']];
    let body = `<div class="tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-act="ttab" data-id="${id}" data-tab="${k}">${l}</button>`).join('')}</div>`;
    if (tab === 'info') {
      const kv = [['Mã CV', t.code], ['Đơn vị', unit(t.unit_id).name], ['Cán bộ chủ trì', staff(t.owner_id).full_name], ['Loại / Mức độ', `${KIND[t.kind]} · ${LEVEL[t.level]}`],
        ['Trạng thái duyệt', APPR[t.approval] + (t.approval_note ? ' – ' + t.approval_note : '')], ['Tỷ trọng KPI', (t.kpi_weight || 0) + '%'],
        ['Tháng thực hiện', t.months.length === 12 ? 'Cả 12 tháng' : t.months.map(m => 'T' + m).join(', ')], ['Hạn trong tháng', 'Ngày ' + t.due_day + (t.deadline_text ? ' · ' + t.deadline_text : '')],
        ['Mã nhiệm vụ QĐ 3269', (t.qd_codes || []).join('; ')], ['Mô tả', t.description], ['Thời gian thực hiện', t.schedule], ['Thời lượng dự kiến', t.duration],
        ['Sản phẩm đầu ra (minh chứng)', t.output], ['Điều kiện tiên quyết', t.prerequisites], ['Phối hợp', t.collaborators],
        ['Người tạo / duyệt', `${staff(t.created_by).full_name} / ${t.approved_by ? staff(t.approved_by).full_name : '—'}`]];
      body += `<dl class="kv">${kv.filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    } else if (tab === 'prog') {
      body += `<div class="mgrid">${MONTHS.map(m => { const on = t.months.includes(m); if (!on) return `<div class="mcell off"><div class="mn">T${m}</div><div class="small">—</div></div>`;
        const s = status(t, m), r = rec(t, m); return `<div class="mcell" data-act="prog" data-id="${t.id}" data-m="${m}" style="${m === focusMonth ? 'outline:2px solid var(--navy)' : ''}"><div class="mn">T${m}</div><div style="margin:4px 0">${stChip(s)}</div><div class="small muted">${r ? r.percent : 0}% · hạn ${fmt(dueDate(t, m)).slice(0, 5)}</div>${r && r.leader_score != null ? `<div class="small b">LĐ chấm: ${r.leader_score}</div>` : ''}</div>`; }).join('')}</div>
        <p class="small muted">${Perm.canUpdateProgress(me, t, db) ? 'Bấm vào tháng để cập nhật tiến độ' + (Perm.canScore(me, t, db) ? ' hoặc chấm điểm.' : '.') : 'Bạn chỉ có quyền xem.'}</p>`;
      const hist = db.progress.filter(p => p.task_id === t.id && (p.note || p.evidence_url || p.leader_note)).sort((a, b) => a.month - b.month);
      if (hist.length) body += `<h4>Ghi chú & minh chứng</h4><div class="list">${hist.map(p => `<div class="it"><b>T${p.month}</b><div class="bd">${p.note ? esc(p.note) + '<br>' : ''}${p.evidence_url ? `<a href="${esc(p.evidence_url)}" target="_blank" rel="noopener">🔗 Minh chứng</a><br>` : ''}${p.leader_note ? `<span class="small"><b>Nhận xét LĐ:</b> ${esc(p.leader_note)}</span>` : ''}</div></div>`).join('')}</div>`;
    } else {
      const rs = db.reminders.filter(r => r.task_id === t.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      body += `<div class="list">${rs.map(r => `<div class="it"><div class="av">${initials(staff(r.from_id).full_name)}</div><div class="bd"><div class="tt">${esc(staff(r.from_id).full_name)} → ${esc(staff(r.to_id).full_name)} <span class="small muted">${new Date(r.created_at).toLocaleString('vi-VN')}</span></div>${esc(r.message)}</div>${r.is_read ? chip('s-xong', 'Đã xem') : chip('s-chua', 'Chưa xem')}</div>`).join('') || '<div class="empty">Chưa có nhắc việc</div>'}</div>`;
    }
    const foot = [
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
    const dueISO = t.kind === 'dot_xuat' && t.months.length === 1 ? iso(new Date(t.year, t.months[0] - 1, t.due_day)) : '';
    modal(isNew ? (isLeader() ? 'Giao việc / thêm đầu việc' : cb ? 'Đề xuất việc đột xuất (ngoài danh mục)' : 'Đề xuất giao việc') : 'Sửa đầu việc', `<form id="tf">
      ${cb ? '<div class="note" style="margin-bottom:12px">Dùng khi phát sinh công việc <b>không có trong danh mục</b> được giao. Đề xuất được gửi tới Phó Trưởng phòng phụ trách để duyệt; Phó TP xác định tỷ trọng KPI khi duyệt (mặc định 5%). Sau khi duyệt, việc xuất hiện trong kế hoạch và được tính KPI.</div>' : ''}
      <div class="row3"><label class="f"><span>Đơn vị</span><select name="unit_id" ${isNew ? '' : 'disabled'}>${units.concat(isNew || units.some(u => u.id === t.unit_id) ? [] : [unit(t.unit_id)]).map(u => opt(u.id, u.name, t.unit_id)).join('')}</select></label>
      <label class="f"><span>Cán bộ chủ trì</span><select name="owner_id"></select></label>
      <label class="f"><span>Mã CV (tùy chọn)</span><input type="text" name="code" value="${esc(t.code || '')}" placeholder="VD: Q-09"></label></div>
      <label class="f"><span>Tên đầu việc *</span><input type="text" name="title" required value="${esc(t.title || '')}"></label>
      <div class="row3"><label class="f ${cb ? 'hidden' : ''}"><span>Loại việc</span><select name="kind">${Object.entries(KIND).map(([k, v]) => opt(k, v, t.kind)).join('')}</select></label>
      <label class="f"><span>Mức độ quan trọng</span><select name="level">${[1, 2, 3].map(l => opt(l, LEVEL[l], t.level)).join('')}</select></label>
      <label class="f ${cb ? 'hidden' : ''}"><span>Tỷ trọng KPI (%)</span><input type="number" name="kpi_weight" min="0" max="100" value="${t.kpi_weight || 0}"></label></div>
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
      `<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="tSave">${isNew ? (isLeader() ? 'Giao việc' : 'Gửi đề xuất') : 'Lưu'}</button>`, box => {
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
            : `<div class="note">Việc sẽ được gửi tới <b>${esc(staff(unit(f.unit_id.value).leader_id).full_name)}</b> (lãnh đạo phụ trách) để duyệt.</div>`;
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
            unit_id: f.unit_id.value, owner_id: f.owner_id.value, code: f.code.value.trim() || null, title: f.title.value.trim(), kind: f.kind.value,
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
          o.approval = mgr() ? f.approval.value : 'cho_duyet';
          closeModal(); act(() => store.upsertTask(o), mgr() ? 'Đã lưu đầu việc' : 'Đã gửi đề xuất, chờ lãnh đạo duyệt');
        };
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
      <label class="f"><span>Email đăng nhập ${store.mode === 'cloud' ? '(cán bộ dùng email này để đăng ký tài khoản)' : ''}</span><input type="email" name="email" value="${esc(s.email || '')}"></label>
      <div class="note small">Phó Trưởng phòng được giám sát và duyệt việc của đơn vị mà mình được chọn là "Lãnh đạo phụ trách" (mục Đơn vị). Tổ trưởng xem được toàn Tổ và đề xuất giao việc.</div></form>`,
      `${id ? '<button class="btn danger" id="sDel">Xóa</button>' : ''}<button class="btn" data-act="close">Hủy</button><button class="btn pri" id="sSave">Lưu</button>`, box => {
        const f = box.querySelector('#sf');
        box.querySelector('#sSave').onclick = () => {
          if (!f.full_name.value.trim()) return toast('Nhập họ tên', true);
          const o = Object.assign({}, s, { full_name: f.full_name.value.trim(), title: f.title.value.trim(), role: f.role.value, unit_id: f.unit_id.value || null, email: f.email.value.trim().toLowerCase() || null, active: f.active.value === '1' });
          closeModal(); act(() => store.upsertStaff(o), 'Đã lưu cán bộ');
        };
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
  function userMenu() {
    const demo = store.mode === 'demo';
    modal('Tài khoản', `<p><b>${esc(me.full_name)}</b><br>${esc(me.title || '')}<br><span class="muted">${esc(ROLE_LABEL[me.role])} · ${esc(me.unit_id ? unit(me.unit_id).name : 'Lãnh đạo Phòng')}</span></p>
      ${demo ? `<div class="note"><b>Chế độ demo</b> – dữ liệu lưu trong trình duyệt này.<label class="f" style="margin-top:8px"><span>Ngày giả lập (xem thử tình trạng giữa năm)</span><input type="date" id="fake" value="${esc(db.settings.fakeToday || '')}"></label>
        <button class="btn sm" id="fakeOk">Áp dụng</button> <button class="btn sm" id="fakeClr">Dùng ngày thực</button> <button class="btn sm danger" id="reset">Khôi phục dữ liệu gốc</button></div>`
        : `<label class="f"><span>Đổi mật khẩu</span><input type="password" id="npw" placeholder="Mật khẩu mới (≥ 8 ký tự)"></label><button class="btn sm" id="pwOk">Đổi mật khẩu</button>`}`,
      `<button class="btn" id="out">${demo ? 'Đổi người dùng' : 'Đăng xuất'}</button>`, box => {
        box.querySelector('#out').onclick = async () => { await store.logout(); closeModal(); boot(); };
        if (demo) {
          box.querySelector('#fakeOk').onclick = () => { closeModal(); act(() => store.setSetting('fakeToday', box.querySelector('#fake').value || null), 'Đã đặt ngày giả lập'); };
          box.querySelector('#fakeClr').onclick = () => { closeModal(); act(() => store.setSetting('fakeToday', null), 'Đã dùng ngày thực'); };
          box.querySelector('#reset').onclick = () => { if (confirm('Xóa toàn bộ dữ liệu demo và khôi phục dữ liệu gốc?')) { store.reset(); location.reload(); } };
        } else box.querySelector('#pwOk').onclick = () => { const v = box.querySelector('#npw').value; if (v.length < 8) return toast('Mật khẩu tối thiểu 8 ký tự', true); act(() => store.updatePassword(v), 'Đã đổi mật khẩu'); };
      });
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
      case 'editTask': openTaskForm(Object.assign({}, db.tasks.find(x => x.id === id))); break;
      case 'delTask': if (confirm('Xóa đầu việc này cùng toàn bộ tiến độ?')) { closeModal(); act(() => store.deleteTask(id), 'Đã xóa'); } break;
      case 'approve': { const t = db.tasks.find(x => x.id === id); closeModal();
        act(async () => { await store.upsertTask(Object.assign({}, t, { approval: 'da_duyet', approval_note: null, kpi_weight: +t.kpi_weight || 5 })); await notifyDecision(t, true); }, 'Đã duyệt và thông báo cho cán bộ'); break; }
      case 'reject': rejectForm(id); break;
      case 'read': act(() => store.markRead(id)); break;
      case 'goMonth': S.month = m; S.week = 0; if (el.dataset.u) S.f.unit = el.dataset.u; location.hash = '#/thang-tuan'; break;
      case 'goOwner': S.f = { unit: '', owner: id, level: '', kind: '', q: '' }; location.hash = '#/ke-hoach'; break;
      case 'week': S.week = +el.dataset.w; route(); break;
      case 'mPrev': S.month = Math.max(1, (S.month || curMonth()) - 1); S.week = 0; route(); break;
      case 'mNext': S.month = Math.min(12, (S.month || curMonth()) + 1); S.week = 0; route(); break;
      case 'kpiDetail': kpiDetail(id); break;
      case 'dpCell': dpCell(id, m); break;
      case 'qdK': S.qdK = el.dataset.k; route(); break;
      case 'editStaff': staffForm(id); break;
      case 'editUnit': unitForm(id); break;
      case 'copyYear': copyYear(); break;
      case 'csvPlan': csv(`ke-hoach-${S.year}.csv`, [['Đơn vị', 'Mã CV', 'Đầu việc', 'Chủ trì', 'Loại', 'Mức', 'Tỷ trọng', 'Mã QĐ 3269'].concat(MONTHS.map(m => 'T' + m))]
        .concat(sortTasks(applyF(live())).map(t => [unit(t.unit_id).name, t.code, t.title, staff(t.owner_id).full_name, KIND[t.kind], t.level, t.kpi_weight, (t.qd_codes || []).join('; ')].concat(MONTHS.map(m => t.months.includes(m) ? ST[status(t, m)] : ''))))); break;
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
    const years = [...new Set(db.tasks.map(t => t.year).concat([S.year, C.DEFAULT_YEAR]))].sort();
    $('#yearSel').innerHTML = years.map(y => opt(y, 'Năm ' + y, S.year)).join('');
    $('#who').innerHTML = `<div class="av">${initials(me.full_name)}</div><div class="nm"><b>${esc(me.full_name)}</b><small>${esc(ROLE_LABEL[me.role])}</small></div>`;
    const db2 = $('#demoBar');
    if (store.mode === 'demo') { db2.classList.remove('hidden'); db2.innerHTML = `<b>CHẾ ĐỘ DEMO</b> – dữ liệu chỉ lưu trên trình duyệt này, đăng nhập không cần mật khẩu. ${db.settings.fakeToday ? `Ngày giả lập: <b>${fmt(today())}</b>.` : ''} Xem README để chuyển sang chế độ chính thức (Supabase).`; }
    route();
  }
  function loginScreen(msg) {
    $('#app').classList.add('hidden'); const L = $('#login'); L.classList.remove('hidden');
    const head = `<h1>Quản lý công việc & KPI</h1><p class="muted" style="margin:0 0 18px">${esc(C.ORG_NAME)}<br>${esc(C.SCHOOL_NAME)}</p>${msg ? `<div class="note" style="margin-bottom:12px">${msg}</div>` : ''}`;
    if (store.mode === 'demo') {
      const groups = [['Lãnh đạo Phòng', s => ['truong_phong', 'pho_truong_phong'].includes(s.role)]].concat(store.all.units.map(u => [u.name, s => s.unit_id === u.id && !['truong_phong', 'pho_truong_phong'].includes(s.role)]));
      L.innerHTML = `<div class="box">${head}<label class="f"><span>Đăng nhập với tư cách (chế độ demo)</span><select id="lu">${groups.map(([g, fn]) => { const ss = store.all.staff.filter(s => s.active && fn(s)); return ss.length ? `<optgroup label="${esc(g)}">${ss.map(s => opt(s.id, `${s.full_name} – ${ROLE_LABEL[s.role]}`)).join('')}</optgroup>` : ''; }).join('')}</select></label>
        <button class="btn pri" id="lgo" style="width:100%;justify-content:center">Vào hệ thống</button>
        <p class="small muted" style="margin-top:14px">Chế độ demo dùng để xem thử: dữ liệu lưu trên trình duyệt, không có mật khẩu. Khi triển khai chính thức, mỗi cán bộ đăng nhập bằng email và mật khẩu riêng.</p></div>`;
      $('#lgo').onclick = async () => { await store.login($('#lu').value); boot(); };
    } else {
      L.innerHTML = `<div class="box">${head}<form id="lf"><label class="f"><span>Email</span><input type="email" name="email" required autocomplete="username"></label>
        <label class="f"><span>Mật khẩu</span><input type="password" name="pw" required autocomplete="current-password"></label>
        <button class="btn pri" style="width:100%;justify-content:center">Đăng nhập</button></form>
        <p class="small" style="margin-top:14px"><a href="javascript:void 0" id="lreg">Đăng ký tài khoản lần đầu</a> · <a href="javascript:void 0" id="lfg">Quên mật khẩu</a></p>
        <p class="small muted">Chỉ đăng ký bằng email đã được Trưởng phòng khai báo trong danh sách cán bộ.</p></div>`;
      $('#lf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await store.login(f.email.value.trim(), f.pw.value); boot(); } catch (er) { toast(er.message, true); } };
      $('#lreg').onclick = () => {
        L.querySelector('.box').innerHTML = `${head}<form id="rf"><label class="f"><span>Họ và tên</span><input type="text" name="name" required></label><label class="f"><span>Email (đã được khai báo)</span><input type="email" name="email" required></label>
          <label class="f"><span>Mật khẩu (≥ 8 ký tự)</span><input type="password" name="pw" minlength="8" required></label><button class="btn pri" style="width:100%;justify-content:center">Đăng ký</button></form><p class="small"><a href="">← Quay lại đăng nhập</a></p>`;
        $('#rf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await store.signup(f.email.value.trim(), f.pw.value, f.name.value.trim()); loginScreen('Đã đăng ký. Vui lòng mở email để xác nhận, sau đó đăng nhập.'); } catch (er) { toast(er.message, true); } };
      };
      $('#lfg').onclick = async () => { const em = prompt('Nhập email để nhận liên kết đặt lại mật khẩu:'); if (em) { try { await store.resetPassword(em.trim()); toast('Đã gửi email đặt lại mật khẩu'); } catch (er) { toast(er.message, true); } } };
    }
  }
  async function boot() {
    try {
      if (!store) {
        store = C.SUPABASE_URL ? new CloudStore(C) : new DemoStore();
        await store.init();
        if (store.mode === 'cloud') store.sb.auth.onAuthStateChange(async ev => {
          if (ev === 'PASSWORD_RECOVERY') { const pw = prompt('Nhập mật khẩu mới (≥ 8 ký tự):'); if (pw && pw.length >= 8) { try { await store.updatePassword(pw); toast('Đã đặt lại mật khẩu'); } catch (er) { toast(er.message, true); } } }
        });
      }
      $('#orgName').textContent = C.ORG_NAME;
      if (store.mode === 'cloud' && store.pendingAccount && store.pendingAccount()) { await store.logout(); return loginScreen('Tài khoản của bạn đang <b>chờ Trưởng phòng kích hoạt</b> (email chưa có trong danh sách cán bộ).'); }
      me = store.me();
      if (!me) return loginScreen();
      $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
      await reload();
    } catch (e) { console.error(e); toast('Lỗi khởi động: ' + (e.message || e), true); }
  }
  boot();
})();
