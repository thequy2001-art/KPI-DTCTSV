// =====================================================================
//  CẤU HÌNH
//  - Để trống SUPABASE_URL  => ứng dụng chạy CHẾ ĐỘ DEMO (dữ liệu lưu trên trình duyệt, không cần mật khẩu)
//  - Điền SUPABASE_URL & SUPABASE_ANON_KEY (Supabase > Project Settings > API) => chế độ chính thức, mỗi cán bộ 1 tài khoản
//  Lưu ý: "anon key" là khóa công khai, được phép để trong mã nguồn; dữ liệu được bảo vệ bằng RLS (schema.sql).
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: 'https://hyaezeadsnctmdtsiqfr.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_pEXqO4uvBwdd9Srkfjequw_6tSUFsFp',
  // false: khi chưa có Supabase và không có máy chủ nội bộ thì KHÔNG mở chế độ demo (tránh lộ dữ liệu mẫu trên web)
  ALLOW_DEMO: false,
  ORG_NAME: 'Tổ Công tác sinh viên – Phòng Đào tạo và Công tác sinh viên',
  DEPT_NAME: 'PHÒNG ĐÀO TẠO VÀ CÔNG TÁC SINH VIÊN',
  TEAM_NAME: 'TỔ CÔNG TÁC SINH VIÊN',
  TEAM_SHORT: 'Tổ CTSV',            // dùng trong tiêu đề báo cáo giao ban
  HK1_START_MONTH: 8,              // học kỳ I / năm học bắt đầu từ tháng 8
  // Giai đoạn cán bộ TỰ KÊ KHAI việc đã làm (năm học 2026–2027, trước khi phân công vị trí việc làm)
  KE_KHAI: { year: 2026, months: [8, 9, 10, 11, 12], label: 'T8–T12/2026' },
  APP_NAME: 'Hệ thống quản lý và phân công nhiệm vụ',
  FOOTER_HTML: '<div class="lg2-foot">Copyright © 2026 by <b>ThS. TRƯƠNG THẾ QUY</b></div>',
  // Hai lĩnh vực trọng tâm của Tổ (việc điều hành chung chỉ hiện ở chế độ "Toàn Tổ")
  LINH_VUC: {
    ctsv: { label: 'Công tác sinh viên', short: 'CTSV', icon: '🎓', color: '#209fbd', soft: '#e3f3f7' },
    ts: { label: 'Tuyển sinh', short: 'Tuyển sinh', icon: '📣', color: '#e0902a', soft: '#fff1d6' },
    chung: { label: 'Điều hành chung', short: 'Chung', icon: '🧭', color: '#7a6fd0', soft: '#efedfb' }
  },
  // Lĩnh vực mặc định theo mã công việc (dùng khi đầu việc chưa lưu trường lĩnh vực)
  LV_BY_CODE: {"PTP-01": "chung", "PTP-02": "ts", "PTP-03": "ctsv", "PTP-04": "chung", "PTP-05": "chung", "PTP-06": "ctsv", "PTP-07": "chung", "PTP-08": "chung", "PTP-09": "chung", "Q-01": "chung", "Q-02": "ctsv", "Q-03": "ctsv", "Q-04": "ctsv", "Q-05": "ctsv", "Q-06": "ctsv", "Q-07": "ctsv", "Q-08": "ctsv", "Q-09": "ctsv", "Q-10": "ctsv", "Q-11": "ts", "H-01": "ctsv", "H-02": "ctsv", "H-03": "ctsv", "H-04": "ctsv", "H-05": "ctsv", "H-06": "ctsv", "H-07": "ctsv", "H-08": "ctsv", "H-09": "ctsv", "T-01": "ts", "T-02": "ctsv", "T-03": "ctsv", "T-04": "ctsv", "T-05": "ctsv", "T-06": "ctsv", "T-07": "ctsv", "P-01": "ctsv", "P-02": "ctsv", "P-03": "ctsv", "P-04": "ctsv", "P-05": "ctsv", "P-06": "ctsv", "HU-01": "ctsv", "HU-02": "ctsv", "HU-03": "ctsv", "HU-04": "ctsv", "HU-05": "ctsv", "HM-01": "ts", "HM-02": "ts", "HM-03": "ts", "HM-04": "ts", "HM-05": "ts", "HM-06": "ts", "HM-07": "ts", "HM-08": "ts", "HM-09": "ctsv", "TH-01": "ts", "TH-02": "ts", "TH-03": "ts", "TH-04": "ts", "TH-05": "ts", "TH-06": "ts", "TH-07": "ts", "TH-08": "ctsv", "TH-09": "ts", "TH-10": "ctsv", "V-01": "ts", "V-02": "ts"},
  SCHOOL_NAME: 'Trường Đại học Sư phạm, Đại học Huế',
  DEFAULT_YEAR: 2027,
  DUE_SOON_DAYS: 7,
  // Quy tắc chấm điểm một đầu việc trong một tháng (có thể chỉnh)
  SCORE: { ON_TIME: 100, LATE: 80, OVERDUE_FACTOR: 0.5 },
  // Ngưỡng xếp loại (điểm KPI từ cao xuống thấp)
  GRADES: [
    { min: 90, label: 'Hoàn thành xuất sắc nhiệm vụ', short: 'HTXS', cls: 'gr1' },
    { min: 70, label: 'Hoàn thành tốt nhiệm vụ', short: 'HTT', cls: 'gr2' },
    { min: 50, label: 'Hoàn thành nhiệm vụ', short: 'HT', cls: 'gr3' },
    { min: 0, label: 'Không hoàn thành nhiệm vụ', short: 'KHT', cls: 'gr4' }
  ]
};
