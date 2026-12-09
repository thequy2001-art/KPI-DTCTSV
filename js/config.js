// =====================================================================
//  CẤU HÌNH
//  - Để trống SUPABASE_URL  => ứng dụng chạy CHẾ ĐỘ DEMO (dữ liệu lưu trên trình duyệt, không cần mật khẩu)
//  - Điền SUPABASE_URL & SUPABASE_ANON_KEY (Supabase > Project Settings > API) => chế độ chính thức, mỗi cán bộ 1 tài khoản
//  Lưu ý: "anon key" là khóa công khai, được phép để trong mã nguồn; dữ liệu được bảo vệ bằng RLS (schema.sql).
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  ORG_NAME: 'Phòng Đào tạo và Công tác sinh viên',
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
