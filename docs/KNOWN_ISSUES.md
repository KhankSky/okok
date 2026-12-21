# Vấn đề và giới hạn hiện tại

- **Chặn push/deploy:** Chưa xác định remote GitHub FocusFlow có quyền ghi. Không push nhầm Git repo khác; không dùng tài khoản chưa xác minh.
- **Xác minh máy thật:** Chưa cài và chưa chạy trên iPhone XS Max. Việc này cần người dùng thao tác trên máy.
- **Giới hạn nền tảng:** iOS có thể suspend PWA; không đảm bảo âm thanh/thông báo đúng lúc khi khóa hoặc đã đóng. Dữ liệu IndexedDB có thể bị xóa/thu hồi theo thiết bị; backup là cần thiết.
- **T01 chỉ là nền tảng:** Tính năng người dùng, offline và pipeline phát hành thuộc T02–T13. Không coi build nền tảng là bản phát hành.
- **Chromium runner mặc định:** Wrapper Chromium trong môi trường build không có binary và tải Playwright chính thức bị chặn. Kiểm lại CI/browser runner khi làm T12.
