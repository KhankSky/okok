# Vấn đề và giới hạn hiện tại

- **Git và deploy:** Nhánh FocusFlow là `focusflow/v1` tại `KhankSky/okok`; không merge vào `main`. Đã push mã nguồn, nhưng lúc kiểm tra Pages chưa bật. Kiểm tra Actions và URL sau khi thiết lập.
- **Xác minh máy thật:** Chưa cài hoặc chạy trên iPhone XS Max. Đây là việc cần kiểm tra trên máy iPhone, không suy từ Chromium/WebKit.
- **Giới hạn nền tảng:** iOS có thể tạm ngưng PWA; không đảm bảo âm thanh/thông báo đúng lúc khi khóa hoặc đã đóng. Dữ liệu IndexedDB có thể bị xóa/thu hồi theo thiết bị; hãy giữ bản sao JSON. Safari và bản mở từ biểu tượng máy chính có thể lưu dữ liệu riêng.
- **Hai tab:** Chỉ một tab ghi lịch sử và cả hai đồng bộ số phiên trong chu kỳ. Tab nhận cập nhật sau có thể không hiện lời mời bắt đầu nghỉ giống tab vừa hoàn thành, nhưng phiên vẫn ghi đúng một lần.
- **Môi trường kiểm thử:** Chromium chạy qua binary tạm trong cloud. WebKit phải chạy ở CI vì môi trường local không tải được browser chính thức. Âm báo thực tế, Wake Lock và tải file trên iPhone vẫn phải thử.
- **Audit 21/12/2026:** dependency production có 0 cảnh báo; công cụ build còn 4 cảnh báo mức moderate. Không ép hạ phiên bản phá build; chỉ dùng pipeline kiểm soát, kiểm tra lại khi bản vá tương thích.
