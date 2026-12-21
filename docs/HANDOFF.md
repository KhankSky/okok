# Bàn giao giữa các phiên

- Repository FocusFlow tách biệt DATN. Trước khi sửa, xem `git status --short --branch`, `git log -5 --oneline`, rồi đọc `PROJECT_PLAN.md`, `PROGRESS.md`, `TEST_REPORT.md` và `DECISIONS.md`.
- `src/types/domain.ts`, `src/database/contracts.ts`, `src/services/contracts.ts` và `src/constants/defaults.ts` là các hợp đồng đã đặt cho phase 2. Báo lead trước khi thay đổi.
- T02/T03/T04/T11 đã có thể bắt đầu sau quality gate nền tảng T01. T02 và T03 có thể đi trước. T04 cần phối hợp thật với T03 tại transaction active/finalize. T11 cần lead cập nhật Vite config và test đa trình duyệt.
- Lệnh chuẩn trong README. Nếu npm cache home không ghi được, dùng `npm --cache /tmp/focusflow-npm-cache ci`; không ghi secret/token vào tài liệu. Nếu dùng Chromium đã cài thì truyền đường dẫn qua env Playwright đã mô tả.
- Không tạo repo từ đầu nếu thấy Git có commit hoặc file chưa commit; không chạy lại task đã hoàn thành. Không push nếu remote chưa xác minh. Không triển khai lẫn dữ liệu test, không tuyên bố đã xác minh iPhone thật.

## Hai cổng nghiệm thu không được đánh đồng

- Git: commit theo task; chỉ push lên remote đã xác minh, không force-push. Thiếu remote hoặc quyền không chặn build/test local.
- Phát hành: chỉ dùng hosting HTTPS được phép, không đổi repo thành public để bật Pages. Khi chuyển hostname, export/import JSON nếu muốn giữ dữ liệu giữa các origin.
- iPhone thật: sau cài từ Safari và mở online từ biểu tượng để hoàn tất cache, mở lại từ biểu tượng ở chế độ máy bay. Dùng một task thử và phiên 60 giây (tắt tự bắt đầu), khóa qua hết giờ, mở lại và tải lại hai lần. Nghiệm thu đúng một phiên hoàn thành, không countdown âm hoặc tự sinh chuỗi phiên. Thử âm thanh ở tiền cảnh riêng. Trạng thái: PENDING MANUAL VERIFICATION; không dùng Playwright thay cho thiết bị thật.

## Mốc release

Các luồng V1 đã tích hợp; dùng `npm run test:coverage` và E2E sau mọi thay đổi. Mã nguồn được chủ repo chọn đưa lên `KhankSky/okok:focusflow/v1`, không ghi lên `main`. T13 cần xác minh Actions, quyền Pages và bài test trên iPhone thật; xem `DEPLOYMENT.md` cho bước tiếp theo. Không nhầm artifact build hoặc nguồn Git là URL ứng dụng.
