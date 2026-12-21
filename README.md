# FocusFlow

Ứng dụng PWA quản lý thời gian tập trung, công việc, dự án và lịch sử năng suất. Thiết kế để dùng cá nhân trên iPhone XS Max, không cần tài khoản hay máy chủ ứng dụng. Xem [tiến độ](docs/PROGRESS.md) để biết trạng thái build, phát hành và xác minh iPhone.

## Sử dụng hằng ngày

1. Mở **Công việc** để tạo dự án, thêm việc, đặt lịch hoặc chọn ưu tiên. Bấm biểu tượng chạy ở một việc để bắt đầu phiên gắn với việc đó.
2. Vào **Tập trung** để chạy nhanh, dừng/tạm dừng hoặc chọn phiên nghỉ. **Lịch sử phiên** có bộ lọc, chỉnh sửa và xóa có xác nhận. Đồng hồ khớp lại khi quay về ứng dụng; iOS có thể không phát âm khi màn hình bị khóa hoặc app bị tạm ngưng.
3. **Trang chủ** dùng cho danh sách hôm nay, thêm nhanh và xem mục tiêu. **Thống kê** hiển thị dữ liệu đã ghi theo ngày/tuần/tháng/năm hoặc khoảng tùy chọn.
4. Ở **Cài đặt → Bộ đếm Pomodoro**, dùng **−5 / +5 phút** hoặc nhập số riêng (ví dụ 40, 45 hoặc 43), sau đó lưu. Phiên đang chạy hoặc đang tạm dừng giữ nguyên thời lượng cũ.
5. Vào **Cài đặt → Sao lưu & dữ liệu** để xuất JSON trước khi đổi địa chỉ app, xóa dữ liệu trình duyệt hoặc đổi máy. Dừng/kết thúc phiên hiện tại trước khi sao lưu JSON hay khôi phục. Có thể xuất CSV chỉ lịch sử tập trung để đọc bảng tính.

Xem [cài và cập nhật trên iPhone](docs/DEPLOYMENT.md#cài-vào-iphone-xs-max). Khi cập nhật, hoàn tất phiên đang chạy rồi đóng và mở lại FocusFlow nếu có thông báo phiên bản mới.

## Phát triển trên Windows

Cần Git và Node.js 22.22.2 hoặc 24.15 trở lên; dự án được kiểm tra với Node 24.

```powershell
npm ci
npm run dev
```

Mở URL Vite in ra. Chạy kiểm tra:

```powershell
npm run typecheck
npm run lint
npm run test:coverage
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

E2E chạy với production build. Nếu đã có Chromium cài sẵn và được phép dùng, đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE` thành đường dẫn tuyệt đối rồi dùng `npm run test:e2e -- --project=chromium-mobile`. Kiểm thử này không phải xác minh Safari trên iPhone.

## Tài liệu

- [Kế hoạch](docs/PROJECT_PLAN.md) · [Tiến độ](docs/PROGRESS.md) · [Bàn giao](docs/HANDOFF.md)
- [Kiến trúc](docs/ARCHITECTURE.md) · [Dữ liệu](docs/DATABASE.md) · [Nghiệp vụ](docs/BUSINESS_RULES.md)
- [Quyết định](docs/DECISIONS.md) · [Kiểm thử](docs/TEST_REPORT.md) · [Vấn đề đã biết](docs/KNOWN_ISSUES.md) · [Triển khai](docs/DEPLOYMENT.md)
