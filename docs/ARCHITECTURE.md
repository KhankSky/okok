# Kiến trúc

React/Vite phục vụ static assets. HashRouter giữ các route nội bộ tại cùng một tài liệu HTML kể cả trên GitHub Pages không cấu hình rewrites. Base tương đối để chạy root hoặc thư mục repo; manifest và scope PWA cần được kiểm tra cùng cấu hình T11.

```text
React UI → Feature Service → Repository Contract → IndexedDB (Dexie)
    ↕ snapshot/runtime
 Zustand + Timer Service (clock injection)
```

`src/types/domain.ts` sở hữu model, `src/database/contracts.ts` sở hữu hợp đồng dữ liệu, `src/services/contracts.ts` sở hữu hợp đồng Clock và Timer. Feature không thao tác IndexedDB từ component. Đọc trạng thái active lúc khôi phục; chỉ persist khi chuyển trạng thái. T04 cung cấp snapshot để UI subscribe mà không render lại toàn app mỗi tick. T11 không tự reload lúc timer chạy. Làm việc trên filesystem, không có API server hoặc CDN bắt buộc.

Layout và nghiệp vụ nằm theo feature. Test unit ở cạnh module hoặc `src/tests`; Playwright chạy trên output production. `dev/fixtures.ts` không được import bởi entry production.

## Đồng bộ nhiều tab

Production data adapter phải serialize thao tác trong một IndexedDB transaction. Một active slot và CAS id/revision chống stale write. Khi kết thúc, cập nhật cycle, ghi session một lần và xóa/tiến active slot trong cùng transaction. Luồng nhận conflict đọc lại nguồn bền vững; không ghi đè.
