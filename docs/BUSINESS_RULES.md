# Quy tắc nghiệp vụ

- Focus 25 phút, nghỉ ngắn 5, nghỉ dài 15. Sau 4 Focus hoàn tất đề xuất nghỉ dài; mục tiêu 8 Focus/ngày; mặc định không tự bắt đầu.
- Focus hoàn tất mới tính Pomodoro. Dừng sớm vẫn ghi thời gian tập trung thực tế nếu dương. Break và thời gian pause không tính tổng Focus. Quick Focus có thể không có task.
- Reset hủy tiến trình; Stop ghi phiên dừng sớm khi phù hợp. Cần xác nhận khi hủy tiến trình hoặc xóa dữ liệu.
- Tính countdown từ timestamp; điều chỉnh khi visibilitychange/pageshow, không đếm âm hay bù hàng loạt phiên sau khi app ngủ. Cấu hình chụp tại lúc bắt đầu.
- Ngày lịch sử dựa trên múi giờ local, tuần từ thứ Hai. Khoảng thời gian dùng đầu bao gồm, cuối loại trừ; thời gian Focus phân bổ qua các đoạn làm thực, không gán cả phiên về ngày bắt đầu. Completion rate = Focus hoàn tất / tất cả Focus đã kết thúc (trừ break); khi không có mẫu hiển thị không có dữ liệu.
- Smart list theo ngày local: Inbox chưa lên lịch; Today hôm nay; Tomorrow ngày kế; 7 ngày tới là từ ngày mai đến hết ngày thứ bảy; Overdue trước hôm nay. Các danh sách đang chờ không gồm task đã hoàn thành. Completed hiển thị task đã hoàn thành.
- Streak dự kiến tính bằng ngày local có ít nhất một Focus hoàn tất; ngày ghi nhận Pomodoro là ngày phiên kết thúc. Xóa/sửa phiên cập nhật kết quả.
- Thiếu quyền chạy nền hoặc âm thanh không có nghĩa timer sai sau khi quay lại; không hứa cảnh báo khi iOS suspend.

## Dashboard và báo cáo

- Inbox: công việc chưa hoàn thành, không ngày; Hôm nay/Ngày mai theo ngày thiết bị; 7 ngày tới từ ngày mai đến hết ngày thứ bảy tính từ hôm nay; Quá hạn trước hôm nay; Đã xong gồm công việc hoàn thành. Các nhóm việc chờ không gồm dự án đã lưu trữ.
- Tổng thời gian dùng working segments của các phiên Focus, gồm phiên dừng sớm, trừ khoảng nghỉ/pause, phân bổ tại nửa đêm theo giờ địa phương. Tỷ lệ hoàn thành = số Focus hoàn thành / tổng Focus hoàn thành và dừng sớm; hiển thị không có dữ liệu nếu mẫu bằng 0. Số phiên và chuỗi ngày dùng ngày kết thúc phiên, số việc dùng ngày hoàn thành.
- Mục tiêu hôm nay độc lập với bộ lọc thời gian; chuỗi hiện tại tính ngược từ ngày kết thúc được chọn (tối đa hôm nay), cho phép ngày cuối chưa có phiên; chuỗi dài nhất chỉ trong khoảng xem.
