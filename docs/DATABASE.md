# Dữ liệu

FocusFlow dùng Dexie, schema IndexedDB phiên bản 2. Migration v1 → v2 thêm index, giữ dữ liệu cũ và thêm giá trị mặc định cho ghi chú/mốc sao lưu thiếu. IndexedDB là kho dữ liệu theo origin; đổi origin có thể không nhìn thấy dữ liệu cũ, cần backup/restore khi chuyển.

| Store         | Khóa                                              | Hướng index và bảo toàn                                                                  |
| ------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| projects      | id                                                | archivedAt/updatedAt khi cần; giữ snapshot tên trong session                             |
| tasks         | id                                                | projectId, scheduledDate, status, completedAt; projectId null cho task độc lập           |
| sessions      | id phát sinh từ active session                    | startedAt/endedAt, taskId, projectId, type/status theo query; lưu đoạn tập trung thực tế |
| activeSession | slot singleton, record chứa session id + revision | Đọc/ghi/CAS trong transaction; không tạo hai slot                                        |
| settings      | settings                                          | Cấu hình mặc định, cycle và lần backup, ghi cùng transaction khi finalize                |

`null` trong model không phải mặc định có chính sách index hiệu quả trong IndexedDB; Repository xử lý trường hợp null bằng bộ lọc ngoài index. Query giao nhau dùng startedAt trước cuối kỳ và endedAt sau đầu kỳ. Giờ lưu dạng epoch milliseconds, planned/actual/paused ở session dùng giây. `workingSegments` dùng epoch milliseconds để phân bổ chính xác qua ngày địa phương. Lưu snapshot tên task/project; xóa liên kết định nghĩa tại T03/T07, không xóa lịch sử mặc định.

Backup JSON có schema version, app version, exportedAt, dữ liệu cần thiết để khôi phục nhất quán. Restore phải validate toàn bộ trước khi ghi và dùng transaction.
