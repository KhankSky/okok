# Quyết định

- **D01 — T01:** Cài PWA từ Safari, không phải native/App Store; không Mac/Xcode/Apple Developer bắt buộc. Không thêm backend mặc định.
- **D02 — T01:** HashRouter và Vite relative base hỗ trợ host static và tải lại route. Kiểm scope SW lại khi T11.
- **D03 — T01:** Timer lưu deadline và đoạn hoạt động, dùng Clock inject. Phiên luôn giữ config và snapshot context tại lúc chạy.
- **D04 — T01:** IndexedDB transaction là hàng rào đa tab, không giả sử chỉ có một JavaScript context. CAS có cả id/revision để tránh stale update khi slot được thay.
- **D05 — T01:** Fixture chỉ nằm dưới dev/test. Không tự seed production.
- **D06 — T01:** Tối đa hai sub-agent, depth một, chỉ tách khi dependency sẵn. Không tạo remote không xác định hoặc deploy khi chưa đủ quyền.
