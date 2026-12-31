# Nhắc Việc BĐS: hướng dẫn

## 1. Đưa lên Cloudflare
Cloudflare tự build mỗi khi nhánh `main` trên GitHub thay đổi. Nối một lần:
1. Cloudflare → Workers & Pages → Create application → GitHub → chọn repo `nhacviec-bds`. Tên Worker giữ là `nhacviec-bds`, Deploy command `npx wrangler deploy`, Build command để trống → Save and Deploy.
2. Mở Worker → Settings → Variables and Secrets, thêm 4 mục loại **Secret**:

| Tên | Giá trị |
|---|---|
| `ADMIN_KEY` | Khoá vào `/quan-tri`, chuỗi ngẫu nhiên từ 24 ký tự |
| `KHOA_MA_HOA` | Chuỗi ngẫu nhiên khác từ 32 ký tự. Đặt một lần, đổi là khách phải đăng nhập Google lại |
| `GOOGLE_CLIENT_ID` | Lấy từ Google Console |
| `GOOGLE_CLIENT_SECRET` | Lấy từ Google Console |

3. Mở `https://nhacviec-bds.tiensyk09.workers.dev/quan-tri`.

Không bao giờ đưa 4 giá trị này lên GitHub. Cách khác là cài từ máy tính: chạy `CAI-DAT.bat`.

Dùng tên miền riêng: thêm `routes` theo ghi chú trong `wrangler.jsonc`, và thêm Redirect URI trong Google Console là `https://TÊN-MIỀN/google/callback`.

`wrangler.jsonc`: đặt `LIEN_HE` thành email của bạn (hiện trong trang quyền riêng tư). `TU_DUYET` = "1" nếu muốn ai đăng nhập Gmail cũng dùng được ngay. Sửa xong đẩy lên GitHub là Cloudflare tự cập nhật.

## 2. Google Console
| Mục | Giá trị |
|---|---|
| API cần bật | Google Sheets API, Google Calendar API |
| Home page | `https://nhacviec-bds.tiensyk09.workers.dev` |
| Privacy policy | `https://nhacviec-bds.tiensyk09.workers.dev/chinh-sach` |
| Terms | `https://nhacviec-bds.tiensyk09.workers.dev/dieu-khoan` |
| Redirect URI | `https://nhacviec-bds.tiensyk09.workers.dev/google/callback` |
| Scopes | `openid`, `.../auth/userinfo.email`, `.../auth/drive.file`, `.../auth/calendar.app.created` |

- Trạng thái **Testing**: chỉ Gmail trong danh sách Test users vào được, và sau 7 ngày phải đăng nhập lại.
- Dùng thật: bấm **Publish app**, rồi gửi Google xét duyệt (verification). Khi chưa duyệt, khách có thể thấy màn hình cảnh báo và tổng số người bị giới hạn ở 100.

## 3. Gửi cho môi giới
> 1. Mở phần Connectors trong ứng dụng AI, chọn thêm connector tuỳ chỉnh, dán: `https://nhacviec-bds.tiensyk09.workers.dev/mcp`
> 2. Bấm kết nối, đăng nhập Google, tích đủ cả hai quyền.
> 3. Trên iPhone, cài ứng dụng Google Calendar, đăng nhập đúng Gmail đó và bật thông báo.
> 4. Nói thử: "Lưu khách chị Lan 0903 123 456, tìm nhà Gò Vấp tầm 3 tỷ 2".

Các câu hay dùng:
- "Hôm nay cần nhắn ai?"
- "Vừa dẫn chị Lan xem căn 12/3 Lê Đức Thọ, thiện chí cao, trả 3 tỷ 3"
- "Mai 9 rưỡi hẹn chị Lan xem nhà"
- "Nhắn hết mấy khách sáng nay rồi"
- "Số chủ căn Lê Đức Thọ?"
- Dán cả đoạn ghi chú iPhone hoặc bảng Excel: "Nhập hết vào sổ"

Muốn AI tự nhắn mỗi sáng, nếu ứng dụng AI có tính năng tác vụ hẹn giờ: "Mỗi sáng 7 giờ 45, dùng Nhắc việc BĐS xem hôm nay cần nhắn ai rồi báo tôi".

## 4. Cách nhắc
| Nhóm | Khi nào nhắc |
|---|---|
| Khách hay dẫn xem | 2 ngày sau lần liên hệ cuối |
| Khách đã lưu | 7 ngày sau lần liên hệ cuối |
| Khách hẹn ngày riêng | Đúng ngày đó |
| Lịch hẹn đi xem | Báo trước 1 ngày và 1 giờ |

Mỗi sáng 8:00 có một thông báo gộp tất cả khách cần nhắn, chưa nhắn thì hôm sau báo tiếp. Đổi số ngày hoặc giờ: nói với AI "nhắc khách dẫn xem sau 3 ngày, lúc 7 giờ rưỡi".

Google Sheet là bản sao để xem và tìm trên điện thoại. Sửa trực tiếp trên Sheet sẽ bị ghi đè; hãy sửa bằng cách nói với AI.

## 5. Giới hạn cần biết
- Cron chạy 36 lượt mỗi sáng, mỗi lượt 3 người (khoảng 108 người). Nhiều hơn thì dùng gói Workers trả phí và tăng `CRON_MOI_LUOT`.
- Muốn sao lưu: `npx wrangler d1 export DB --remote --output=sao-luu.sql`.
