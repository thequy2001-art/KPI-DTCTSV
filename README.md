# Hệ thống quản lý và phân công nhiệm vụ – Tổ Công tác sinh viên

**Phòng Đào tạo và Công tác sinh viên – Trường Đại học Sư phạm, Đại học Huế**

Ứng dụng web theo dõi công việc 12 tháng và chấm điểm KPI cho Tổ Công tác sinh viên. Công việc được chia theo hai lĩnh vực trọng tâm: **Công tác sinh viên** và **Tuyển sinh**. Ứng dụng dùng được trên máy tính và điện thoại, và có thể "Thêm vào màn hình chính".

- Giao diện chạy trên **GitHub Pages**.
- Dữ liệu và tài khoản nằm trên **Supabase**.
- Quyền xem và quyền sửa được kiểm soát ngay tại máy chủ bằng Row Level Security.

Ngoài bản web, ứng dụng còn chạy được trên máy chủ nội bộ (thư mục `server/`, `KHOI_DONG_KPI.bat`). Phần đó không nằm trong kho mã này.

## Chức năng chính
| Mục | Nội dung |
|---|---|
| **Thanh lĩnh vực** | Ở đầu mọi trang có ba lựa chọn: **Toàn Tổ / Công tác sinh viên / Tuyển sinh**. Chọn một lĩnh vực thì mọi bảng, biểu đồ và KPI trên trang chỉ tính phần thuộc lĩnh vực đó |
| **Tổng quan** | Thẻ "Hai lĩnh vực trọng tâm": số việc, tỷ lệ hoàn thành, số lượt quá hạn, mật độ 12 tháng và cán bộ tham gia. Bức tranh 12 tháng theo lĩnh vực, hoặc theo cán bộ khi đã chọn một lĩnh vực |
| **Hệ thống quản lý và phân công nhiệm vụ** | Bảng cán bộ × 12 tháng. Có nhóm Toàn Tổ và từng nhóm lĩnh vực, kèm tỷ trọng KPI và KPI lũy kế. Bấm vào ô để xem danh sách việc |
| **Kế hoạch 12 tháng** | Bảng đầu việc × tháng, tô màu theo tình trạng, gắn nhãn lĩnh vực. Lọc theo cán bộ, mức độ, loại việc. Xuất CSV |
| **Theo tháng / tuần, Việc của tôi** | Theo dõi việc trong tháng. Cán bộ cập nhật tiến độ và minh chứng |
| **Giao việc & duyệt, Đánh giá KPI** | Giao việc và chọn lĩnh vực cho từng đầu việc. Chấm điểm và xếp loại HTXS/HTT/HT/KHT |
| **Đối chiếu QĐ 3269, Nhắc việc** | Ma trận nhiệm vụ Điều 10 và đôn đốc cán bộ |

Đầu việc thuộc nhóm "Điều hành chung" (điều hành Tổ, kiểm soát văn bản, hội đồng…) chỉ được tính ở chế độ Toàn Tổ.

## Triển khai bản web
1. **Supabase**
   - Tạo Project tại https://supabase.com, chọn khu vực Singapore.
   - Vào **SQL Editor**, chạy toàn bộ `supabase/schema.sql`.
   - Chạy tiếp file dữ liệu khởi tạo do quản trị viên giữ riêng. File này chứa danh sách cán bộ và đầu việc nên **không** đưa lên kho mã công khai.
2. **Email cán bộ.** Điền email công vụ của từng cán bộ theo các dòng `update staff set email = …` ở cuối file dữ liệu khởi tạo.
3. **Khóa kết nối.** Vào **Project Settings → API**, chép *Project URL* và khóa *anon public* vào `js/config.js`:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJ...',
   ```
   Khóa *anon* là khóa công khai, được phép để trong mã nguồn. **Không** dán khóa *service_role*.
4. **Địa chỉ trang.** Vào **Authentication → URL Configuration**, đặt *Site URL* là `https://thequy2001-art.github.io/KPI-DTCTSV/`.
5. **GitHub Pages.** Vào **Settings → Pages**, chọn *Deploy from a branch*, nhánh `main`, thư mục `/ (root)`.
6. **Tài khoản.** Mỗi cán bộ mở ứng dụng, chọn **Đăng ký tài khoản lần đầu** bằng đúng email đã khai báo, xác nhận email rồi đăng nhập.

Khi chưa điền Supabase, trang web chỉ hiện thông báo "Chưa kết nối dữ liệu". Bản web không chạy chế độ demo để không lộ dữ liệu mẫu.

## Quy tắc tính điểm KPI (chỉnh trong `js/config.js`)
Mỗi đầu việc được chấm điểm theo từng tháng thực hiện:
- đúng hạn: **100**;
- sau hạn: **80**;
- quá hạn chưa xong: **% tiến độ × 0,5**.

Lãnh đạo có thể chấm điểm thay thế. KPI cá nhân là trung bình có trọng số theo tỷ trọng KPI của từng đầu việc.

Xếp loại:
- từ 90 điểm: HTXS;
- từ 70 điểm: HTT;
- từ 50 điểm: HT;
- dưới 50 điểm: KHT.

## Cấu trúc thư mục
```
index.html            giao diện, CSS
img/                  logo Trường ĐHSP, Đại học Huế và biểu tượng ứng dụng
js/config.js          cấu hình (Supabase, lĩnh vực, quy tắc điểm, năm mặc định)
js/store.js           lớp dữ liệu và quy tắc phân quyền
js/app.js             giao diện và nghiệp vụ
supabase/schema.sql   cấu trúc dữ liệu và RLS cho Supabase
```
