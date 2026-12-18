// =====================================================================
//  BÁO CÁO GIAO BAN ĐỊNH KỲ – kỳ báo cáo & xuất Word theo mẫu của Phòng
//  - Kỳ: 2 tháng (giao ban), Quý, Học kỳ, Năm học
//  - Xuất .docx bằng cách điền vào mẫu gốc (js/tpl/*.docx) => giữ nguyên định dạng mẫu
// =====================================================================
(function () {
  const C = window.APP_CONFIG || {};
  const HK1 = C.HK1_START_MONTH || 8;          // Học kỳ I bắt đầu từ tháng 8, năm học từ tháng 8 đến tháng 7
  const PT = {
    '2t': { label: '2 tháng (giao ban)', len: 2 },
    q: { label: 'Quý', len: 3 },
    hk: { label: 'Học kỳ', len: 6 },
    nh: { label: 'Năm học', len: 12 }
  };
  const ROMAN = ['', 'I', 'II', 'III', 'IV'];
  const pad = n => String(n).padStart(2, '0');
  const shift = (y, m, k) => { const i = y * 12 + (m - 1) + k; return { y: Math.floor(i / 12), m: (i % 12) + 1 }; };
  function startOf(type, y, m) {
    if (type === '2t') return { y, m: m - ((m - 1) % 2) };
    if (type === 'q') return { y, m: m - ((m - 1) % 3) };
    const len = PT[type].len, off = ((m - HK1) % len + len) % len;
    return shift(y, m, -off);
  }
  const make = (type, s) => ({ type, y: s.y, m: s.m, len: PT[type].len, key: `${type}:${s.y}-${pad(s.m)}` });
  const of = (type, y, m) => make(type, startOf(type, y, m));
  const parse = key => { const r = /^(2t|q|hk|nh):(\d{4})-(\d{2})$/.exec(key || ''); return r ? make(r[1], { y: +r[2], m: +r[3] }) : null; };
  const next = p => make(p.type, shift(p.y, p.m, p.len));
  const months = p => Array.from({ length: p.len }, (_, i) => shift(p.y, p.m, i));
  // Các kỳ có ít nhất một tháng thuộc năm kế hoạch
  function listFor(type, year) {
    const out = []; let p = of(type, year, 1);
    while (p.y < year || (p.y === year && p.m <= 12)) { out.push(p); p = next(p); if (p.y > year) break; }
    return out;
  }
  // Tên kỳ theo văn phong mẫu
  function name(p, style) {
    const ms = months(p), last = ms[ms.length - 1];
    if (p.type === '2t') {
      const a = ms[0], b = last;
      if (style === 'amp') return `tháng ${pad(a.m)}&${pad(b.m)}/${b.y}`;                       // tháng 01&02/2026
      if (style === 'comma') return `tháng ${a.m}, ${b.m}`;                                      // tháng 9, 10
      if (style === 'va') return `tháng ${a.m} và ${b.m} năm ${b.y}`;                            // tháng 9 và 10 năm 2026
      if (style === 'vathang') return `tháng ${a.m} và tháng ${b.m} năm ${b.y}`;
      if (style === 'nam') return `tháng ${pad(a.m)}&${pad(b.m)} năm ${b.y}`;
      return `Tháng ${a.m}–${b.m}/${b.y}`;
    }
    if (p.type === 'q') return `quý ${ROMAN[(p.m - 1) / 3 + 1]} năm ${p.y}`;
    if (p.type === 'hk') return p.m === HK1 ? `học kỳ I năm học ${p.y}–${p.y + 1}` : `học kỳ II năm học ${p.y - 1}–${p.y}`;
    return `năm học ${p.y}–${p.y + 1}`;
  }
  const short = p => {
    const ms = months(p), a = ms[0], b = ms[ms.length - 1];
    const rng = `T${a.m}/${a.y}–T${b.m}/${b.y}`;
    return p.type === '2t' ? `Tháng ${a.m}–${b.m}/${b.y}` : `${cap(name(p))} (${rng})`;
  };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const up = s => s.toLocaleUpperCase('vi');

  // Tiêu đề, đề mục theo hai mẫu
  function headings(kind, p) {
    const n = next(p), two = p.type === '2t';
    if (kind === 'to') {
      const sameYear = two && months(p).slice(-1)[0].y === months(n).slice(-1)[0].y;
      return {
        T1: two ? `BÁO CÁO GIAO BAN CÔNG TÁC ${up(sameYear ? name(p, 'comma') : name(p, 'va'))}` : `BÁO CÁO CÔNG TÁC ${up(name(p))}`,
        T2: `VÀ PHƯƠNG HƯỚNG, NHIỆM VỤ ${up(two ? (sameYear ? name(n, 'comma') + ' năm ' + n.y : name(n, 'va')) : name(n))}`,
        H1: `PHẦN I. BẢNG ĐÁNH GIÁ CÁC HOẠT ĐỘNG ĐÃ THỰC HIỆN TRONG ${up(two ? name(p, 'va') : name(p))}`,
        H2: `PHẦN II. BẢNG PHƯƠNG HƯỚNG, NHIỆM VỤ CÔNG TÁC ${up(two ? name(n, 'vathang') : name(n))}`,
        H3: `PHẦN III. CÁC ĐỀ XUẤT, KIẾN NGHỊ CỦA ${up(C.TEAM_SHORT || 'Tổ CTSV')}`
      };
    }
    return {
      T1: two ? `GIAO BAN CÔNG TÁC ${up(name(p, 'amp'))}` : `CÔNG TÁC ${up(name(p))}`,
      T2: `VÀ PHƯƠNG HƯỚNG, NHIỆM VỤ ${up(two ? name(n, 'amp') : name(n))}`,
      H1: `I. Các hoạt động đã thực hiện trong ${two ? name(p, 'amp') : name(p)}`,
      H2: `II. Nội dung công việc ${two ? name(n, 'nam') : name(n)}`
    };
  }
  const hueDate = iso => {
    const d = iso ? new Date(iso + 'T00:00:00') : new Date();
    return `Huế, ngày ${pad(d.getDate())} tháng ${pad(d.getMonth() + 1)} năm ${d.getFullYear()}`;
  };

  // ---------- xuất Word ----------
  let zipLoading = null;
  function loadZip() {
    if (window.JSZip) return Promise.resolve();
    return zipLoading = zipLoading || new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = 'js/vendor/jszip.min.js';
      s.onload = ok; s.onerror = () => { zipLoading = null; bad(new Error('Không tải được thư viện tạo tệp Word')); };
      document.head.appendChild(s);
    });
  }
  const xe = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ml = v => xe(v).split(/\r?\n/).join('</w:t><w:br/><w:t xml:space="preserve">');
  async function docx(kind, vals, tables, fileName) {
    await loadZip();
    const res = await fetch(`js/tpl/mau-bao-cao-${kind === 'to' ? 'to' : 'ca-nhan'}.docx?v=1`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('Không tải được mẫu báo cáo');
    const zip = await window.JSZip.loadAsync(await res.arrayBuffer());
    let x = await zip.file('word/document.xml').async('string');
    for (const [pre, rows] of Object.entries(tables)) {
      const re = new RegExp(`<!--ROW:${pre}-->([\\s\\S]*?)<!--/ROW:${pre}-->`);
      const m = re.exec(x); if (!m) continue;
      const list = rows.length ? rows : [[]];
      const html = list.map(r => m[1].replace(new RegExp(`\\{\\{${pre}(\\d+)\\}\\}`, 'g'), (_, i) => ml(r[+i]))).join('');
      x = x.slice(0, m.index) + html + x.slice(m.index + m[0].length);
    }
    x = x.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k) => ml(vals[k]));
    zip.file('word/document.xml', x);
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  window.REPORT = { PT, HK1, of, parse, next, months, listFor, name, short, headings, hueDate, docx, cap };
})();
