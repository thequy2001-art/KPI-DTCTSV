# KPI-DTCTSV – Ứng dụng quản lý công việc & KPI, Phòng Đào tạo và Công tác sinh viên

Ứng dụng web chạy trên **GitHub Pages** (miễn phí). Dùng được trên máy tính và điện thoại, có thể "Thêm vào màn hình chính" như một ứng dụng.
Dữ liệu và tài khoản lưu trên **Supabase** (miễn phí). Quyền xem và sửa được kiểm soát ngay tại máy chủ (Row Level Security).

## Chức năng
| Mục | Nội dung |
|---|---|
| **Điều phối nhân sự** | (TP, Phó TP) Bảng tải việc cán bộ × 12 tháng của **toàn Phòng**, việc quá hạn, tổng tỷ trọng, KPI. Dùng để điều phối, huy động cán bộ đơn vị khác khi cần |
| **Tổng quan** | Bức tranh 12 tháng theo từng Tổ/Trung tâm, số việc trong tháng, việc hoàn thành, quá hạn, sắp đến hạn, tiến độ từng cán bộ. Có nút **Nhắc** |
| **Kế hoạch 12 tháng** | Bảng đầu việc × 12 tháng, tô màu theo tình trạng. Lọc theo đơn vị, cán bộ, mức độ, loại việc. Xuất CSV |
| **Theo tháng / tuần** | Việc trong tháng, chia theo từng tuần (theo hạn hoàn thành) |
| **Việc của tôi** | Cán bộ cập nhật tiến độ (trạng thái, %, ngày hoàn thành, link minh chứng) và đề xuất việc đột xuất |
| **Giao việc & duyệt** | Phó TP/TP giao việc, duyệt, sửa hoặc từ chối đề xuất. Kiểm tra tổng tỷ trọng KPI = 100% cho từng người |
| **Đánh giá KPI** | Điểm theo tháng, quý, 6 tháng, năm; xếp loại HTXS/HTT/HT/KHT; xem chi tiết; xuất CSV |
| **Đối chiếu QĐ 3269** | Ma trận Điều 10 (khoản 1–9) với các đầu việc, tự tính độ phủ, lọc nhiệm vụ chưa giao |
| **Nhắc việc** | Lãnh đạo và Tổ trưởng gửi nhắc; cán bộ nhận thông báo 🔔 |
| **Cán bộ & đơn vị** | Trưởng phòng quản lý cán bộ, vai trò, lãnh đạo phụ trách đơn vị và tạo kế hoạch năm mới |

### Phân quyền
- **Trưởng phòng:** xem và quản lý toàn Phòng.
- **Phó Trưởng phòng:** **xem** bức tranh toàn Phòng để điều phối; chỉ **giao, duyệt, chấm điểm, nhắc việc** trong đơn vị mình là "lãnh đạo phụ trách". Có thể giao việc cho cán bộ đơn vị khác khi cần huy động.
- **Tổ trưởng:** xem toàn Tổ, đề xuất giao việc (chờ Phó TP duyệt), nhắc việc.
- **Cán bộ:** chỉ thấy việc của mình, cập nhật tiến độ. Có thể tự **mở việc đột xuất ngoài danh mục**; Phó TP phụ trách duyệt (đặt tỷ trọng KPI, mặc định 5%) hoặc từ chối; cán bộ nhận thông báo kết quả ở mục 🔔.

Dữ liệu khởi tạo gồm 4 đơn vị, 4 lãnh đạo Phòng, 7 cán bộ Tổ CTSV, 45 đầu việc lấy từ file KPI v9 (năm 2027) và 63 nhiệm vụ của Điều 10 QĐ 3269. Cán bộ các Tổ khác, cùng việc của họ, do Trưởng phòng/Phó TP nhập thêm trong ứng dụng.

---

## A. Xem thử ngay (chế độ demo)
Mở `index.html` qua một máy chủ web, hoặc đưa lên GitHub Pages như phần C, khi `js/config.js` vẫn **để trống** `SUPABASE_URL`.
- Đăng nhập bằng cách chọn tên cán bộ, không cần mật khẩu.
- Dữ liệu chỉ lưu trên trình duyệt đang dùng.
- Ở menu tài khoản (bấm vào tên góc phải) có **Ngày giả lập** để xem tình trạng giữa năm, và nút khôi phục dữ liệu gốc.

## B. Triển khai chính thức (mỗi cán bộ một tài khoản)
1. Tạo tài khoản và một **Project** mới tại https://supabase.com. Chọn khu vực Singapore.
2. Vào **SQL Editor**, chạy toàn bộ `supabase/schema.sql`, sau đó chạy `supabase/seed.sql`.
3. Khai báo email của Trưởng phòng (chạy trong SQL Editor):
   ```sql
   update staff set email = 'email-cua-truong-phong@...' where full_name = 'Phạm Quang Trung';
   ```
4. Vào **Project Settings → API**, chép *Project URL* và khóa *anon public*, dán vào `js/config.js`:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJ...',
   ```
   Khóa *anon* là khóa công khai nên để trong mã nguồn được. **Không** dán khóa *service_role*.
5. Vào **Authentication → URL Configuration**, đặt *Site URL* là địa chỉ GitHub Pages của ứng dụng (phần C).
6. Trưởng phòng mở ứng dụng, chọn **Đăng ký tài khoản lần đầu** bằng email đã khai báo, xác nhận email rồi đăng nhập.
7. Trong **Cán bộ & đơn vị**, Trưởng phòng:
   - điền email cho từng cán bộ (29 người);
   - chọn vai trò (Phó TP, Tổ trưởng, Cán bộ) và đơn vị;
   - kiểm tra "Lãnh đạo phụ trách" của từng đơn vị.
8. Từng cán bộ tự đăng ký bằng đúng email đã khai báo. Email lạ sẽ ở trạng thái **chờ kích hoạt** và không xem được dữ liệu.

## C. Đưa lên GitHub Pages
1. Tạo repository (có thể để *Private* nếu tài khoản GitHub có gói hỗ trợ Pages cho repo riêng tư; nếu không thì để *Public*, vì dữ liệu nằm ở Supabase chứ không nằm trong mã).
2. Tải toàn bộ thư mục này lên nhánh `main`.
3. Vào **Settings → Pages → Build and deployment**, chọn *Deploy from a branch*, nhánh `main`, thư mục `/ (root)`.
4. Sau 1–2 phút, ứng dụng chạy tại `https://<tài-khoản>.github.io/<tên-repo>/`.

> Lưu ý: ở chế độ demo, ai mở được link cũng chọn được tên bất kỳ để vào. Hãy chuyển sang Supabase trước khi chia sẻ link cho toàn Phòng.

## D. Quy tắc tính điểm KPI (chỉnh trong `js/config.js`)
- Mỗi đầu việc trong mỗi tháng thực hiện được tính điểm như sau:
  - hoàn thành đúng hạn: **100**;
  - hoàn thành sau hạn: **80**;
  - quá hạn chưa xong: **% tiến độ × 0,5**;
  - tháng chưa đến hạn và chưa xong: chưa tính.
- Lãnh đạo có thể **chấm điểm thay thế** (0–100) kèm nhận xét chất lượng.
- KPI cá nhân là trung bình có trọng số theo tỷ trọng KPI của từng đầu việc.
- Xếp loại: ≥90 HTXS; ≥70 HTT; ≥50 HT; dưới 50 KHT.

## Cấu trúc thư mục
```
index.html            giao diện, CSS
js/config.js          cấu hình (Supabase, quy tắc điểm, năm mặc định)
js/seed.js            dữ liệu khởi tạo cho chế độ demo
js/store.js           lớp dữ liệu (demo/Supabase) và quy tắc phân quyền
js/app.js             các màn hình
supabase/schema.sql   bảng, phân quyền RLS, trigger
supabase/seed.sql     dữ liệu khởi tạo cho Supabase
```
