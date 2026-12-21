# Bàn giao giữa các phiên

- Repository FocusFlow tách biệt DATN. Trước khi sửa, xem `git status --short --branch`, `git log -5 --oneline`, rồi đọc `PROJECT_PLAN.md`, `PROGRESS.md`, `TEST_REPORT.md` và `DECISIONS.md`.
- `src/types/domain.ts`, `src/database/contracts.ts`, `src/services/contracts.ts` và `src/constants/defaults.ts` là các hợp đồng đã đặt cho phase 2. Báo lead trước khi thay đổi.
- T02/T03/T04/T11 đã có thể bắt đầu sau quality gate nền tảng T01. T02 và T03 có thể đi trước. T04 cần phối hợp thật với T03 tại transaction active/finalize. T11 cần lead cập nhật Vite config và test đa trình duyệt.
- Lệnh chuẩn trong README. Nếu npm cache home không ghi được, dùng `npm --cache /tmp/focusflow-npm-cache ci`; không ghi secret/token vào tài liệu. Nếu dùng Chromium đã cài thì truyền đường dẫn qua env Playwright đã mô tả.
- Không tạo repo từ đầu nếu thấy Git có commit hoặc file chưa commit; không chạy lại task đã hoàn thành. Không push nếu remote chưa xác minh. Không triển khai lẫn dữ liệu test, không tuyên bố đã xác minh iPhone thật.
