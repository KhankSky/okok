# Vấn đề và giới hạn hiện tại

- **Chặn push/deploy:** Chưa xác định remote GitHub FocusFlow có quyền ghi. Không push nhầm Git repo khác; không dùng tài khoản chưa xác minh.
- **Xác minh máy thật:** Chưa cài và chưa chạy trên iPhone XS Max. Việc này cần người dùng thao tác trên máy.
- **Giới hạn nền tảng:** iOS có thể suspend PWA; không đảm bảo âm thanh/thông báo đúng lúc khi khóa hoặc đã đóng. Dữ liệu IndexedDB có thể bị xóa/thu hồi theo thiết bị; backup là cần thiết.
- **T01 chỉ là nền tảng:** Tính năng người dùng, offline và pipeline phát hành thuộc T02–T13. Không coi build nền tảng là bản phát hành.
- **Chromium runner mặc định:** Wrapper Chromium trong môi trường build không có binary và tải Playwright chính thức bị chặn. Đã dùng Chromium headless tạm để chạy smoke; kiểm lại CI/WebKit khi làm T12.
- **Audit công cụ build:** `npm audit` báo 4 mục mức moderate ở nhóm dependency phát triển gồm vite-plugin-pwa, workbox-build, glob và minimatch. Bản đồ dependency production `--omit=dev` báo 0 tại thời điểm T01. T11/T13 kiểm tra bản vá và không sử dụng cấu hình hoặc đầu vào build không tin cậy.
