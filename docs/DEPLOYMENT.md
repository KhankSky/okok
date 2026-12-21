# Triển khai FocusFlow

## Build và kiểm tra từ bản sản xuất

Yêu cầu Node.js 24 và npm. Từ repo:

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run preview
```

Playwright WebKit là kiểm tra bằng engine, không phải Safari trên iPhone vật lý. Dùng link localhost cho kiểm tra trên máy phát triển; URL HTTP qua địa chỉ LAN không xác minh service worker trên iPhone. Production cần HTTPS.

## GitHub Actions và Pages

Workflow **FocusFlow checks and Pages** chạy khi push nhánh `focusflow/v1`; không cần đổi nhánh mặc định `main`. Mọi bài kiểm tra phải qua trước triển khai. Nếu repo chưa bật Pages thì deploy được bỏ qua, không phải đã phát hành. Không cần nhập token hoặc dữ liệu cá nhân vào repo.

Người có quyền quản trị tại [Settings → Pages của KhankSky/okok](https://github.com/KhankSky/okok/settings/pages) chọn **Build and deployment → Source → GitHub Actions**. Nếu môi trường `github-pages` hạn chế nhánh, chỉ thêm/cho phép đúng `focusflow/v1`, không mở rộng quyền cho mọi nhánh. Không đổi quyền riêng tư hoặc bật dịch vụ trả phí. Sau khi bật, vào [Actions](https://github.com/KhankSky/okok/actions) và chạy lại toàn bộ lượt mới nhất cho nhánh này, hoặc push commit tiếp theo. Nút **Run workflow** không nhất thiết xuất hiện khi workflow chỉ có trên nhánh riêng.

Vite dùng base tương đối `./`; các tài nguyên, manifest và service worker đã được thiết kế cùng scope thư mục. Hash routing dùng dạng `/okok/#/focus`, nên refresh không cần server rewrite. Lấy URL production thực tế từ bước deploy thành công, sau đó kiểm tra trang, manifest, icon, thư mục assets, scope và offline.

## Cài vào iPhone XS Max

1. Mở URL HTTPS đã xác minh bằng Safari.
2. Nhấn **Chia sẻ → Thêm vào MH chính**; nếu có tuỳ chọn mở dưới dạng ứng dụng web, bật nó.
3. Mở từ icon FocusFlow khi đang online và chờ báo sẵn sàng dùng ngoại tuyến.
4. Dùng dữ liệu thử: bật chế độ máy bay và mở lại từ icon. Tạo một công việc và thử một phiên Focus 1 phút, tắt tự bắt đầu. Khóa màn hình qua thời điểm hết giờ, mở lại rồi tải lại hai lần.
5. Kỳ vọng: một phiên duy nhất trong Lịch sử, không tạo phiên nối tiếp, công việc vẫn còn. Kiểm tra âm báo trong khi app đang mở ở một lượt thử riêng. Không kỳ vọng có âm đúng lúc khi màn hình khóa hoặc app bị đóng.
6. Trước khi chuyển sang URL khác hoặc xóa dữ liệu website, xuất JSON từ **Cài đặt → Sao lưu & dữ liệu**. Khôi phục từ màn hình ứng dụng mới sau khi xem trước, chỉ khi không có phiên đang chạy hoặc tạm dừng.

Trạng thái iPhone thật: **PENDING MANUAL VERIFICATION** đến khi có kết quả trực tiếp.
