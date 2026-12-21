# Triển khai và xác minh iPhone

T13 chưa triển khai. T01 chỉ kiểm tra môi trường và điểm vào build. GitHub Pages là đích dự kiến nếu tài khoản/repo đủ điều kiện miễn phí và không cần thay đổi quyền riêng tư. Không có URL công khai đã xác minh.

Sau khi T11/T13 hoàn tất, kiểm tra GitHub Actions, assets, manifest, service worker, HTTPS và đường dẫn con. Mở trang với chính origin dự kiến trước khi kiểm offline.

## Kiểm tra trên máy thật (chưa thực hiện)

1. Mở URL bằng Safari trên iPhone XS Max.
2. Chọn Chia sẻ → Thêm vào Màn hình chính.
3. Mở biểu tượng, chờ tài nguyên được tải/cache.
4. Bật chế độ máy bay, mở lại và thử hành động cốt lõi.
5. Tạo dữ liệu thử, đóng/mở lại rồi kiểm tra dữ liệu.
6. Chạy timer, khóa màn hình, trở lại và kiểm thời gian; không kỳ vọng JS luôn chạy hoặc âm báo phát khi iOS suspend.
7. Xuất backup, thử restore trên dữ liệu kiểm thử có xác nhận.

WebKit mô phỏng không đủ để đánh dấu máy thật đã PASS.
