# FocusFlow

FocusFlow là PWA cá nhân ngoại tuyến, giao diện tiếng Việt, ưu tiên iPhone XS Max 414 × 896. Không làm việc trong repo DATN.

## Tiếp tục công việc

1. Đọc PROJECT_PLAN, PROGRESS, HANDOFF và DECISIONS trong `docs/`.
2. Chạy `git status --short --branch` và xác minh repo, nhánh, remote trước khi sửa.
3. Chọn task đã đủ phụ thuộc, chỉ sửa file thuộc phạm vi được giao.
4. Chạy test đi qua điểm vào mà người dùng sử dụng; ghi kết quả thực tế và phần chưa xác minh.
5. Cập nhật tiến độ và bàn giao, Conventional Commit một task một commit nếu có thể. Push thường xuyên vào đúng remote được phép; không force-push, không xóa nhánh, không ghi đè thay đổi người dùng, không ghi secrets hay dữ liệu cá nhân.

## Quy ước

- React + TypeScript strict. Đặt tên code bằng tiếng Anh. Nội dung UI, hướng dẫn sử dụng bằng tiếng Việt.
- Timer engine không phụ thuộc React. Epoch milliseconds cho timestamp, định dạng ngày địa phương YYYY-MM-DD cho lịch. Không dùng tick để quyết định thời hạn.
- IndexedDB là nguồn bền vững; Zustand quản lý trạng thái runtime/UI; không tạo hai nguồn dữ liệu chính.
- Không nạp dữ liệu mẫu vào production. Cô lập các bộ dữ liệu phát triển và test.
- Sau mỗi phase chạy typecheck, lint, test, build và kiểm tra hồi quy trước khi bắt đầu phase sau.
- Fast nếu công cụ cho phép, không dùng Ultrafast, không tăng reasoning quá medium, không tự nâng premium hoặc phát sinh chi phí. Tối đa hai sub-agent, độ sâu một; lead sở hữu package, lockfile, router và cấu hình chung. T01 đi trước song song.
- Không bật Pages nếu làm thay đổi tính riêng tư hoặc phát sinh chi phí mà chưa được phép. WebKit giả lập không thay thế Safari trên máy thật.
