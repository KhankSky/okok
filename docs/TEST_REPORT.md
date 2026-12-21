# Báo cáo kiểm thử

## T01 — Nền tảng, 2026-12-21

| Kiểm tra                   | Kết quả | Bằng chứng                                                                                    |
| -------------------------- | ------- | --------------------------------------------------------------------------------------------- |
| Cài lại từ lockfile        | PASS    | `npm ci`, Node 24.24.0, npm 11.21.3                                                           |
| TypeScript                 | PASS    | `npm run typecheck`, 0 lỗi                                                                    |
| ESLint                     | PASS    | `npm run lint`, 0 lỗi/cảnh báo của ESLint                                                     |
| Vitest                     | PASS    | 2 test: entry screen và điều hướng từ route không hợp lệ                                      |
| Vite dev                   | PASS    | HTTP 200 cho HTML và module entry sau khi dev server khởi động                                |
| Production build           | PASS    | `npm run build`, Vite 8.4.5 tạo HTML, CSS, JS                                                 |
| Production preview         | PASS    | HTTP 200 cho HTML và hai asset entry; fixture phát triển không xuất hiện trong JS entry       |
| Playwright discovery       | PASS    | `npx playwright test --list`, mỗi project Chromium và WebKit tìm thấy một test                |
| Playwright Chromium chuẩn  | BLOCKED | Wrapper hệ thống không có binary và official Playwright CDN trả 403 trong môi trường hiện tại |
| Playwright Chromium mobile | PASS    | 1/1 với headless Chromium 158.0.8127.0 tạm, qua preview build tại 414 × 896 CSS px            |
| Playwright WebKit          | NOT RUN | Phụ thuộc browser runner; kiểm đầy đủ ở T12                                                   |
| npm audit production       | PASS    | `npm audit --omit=dev` báo 0 advisory tại lần chạy; không phải security audit đầy đủ          |
| iPhone XS Max vật lý       | NOT RUN | Không có máy thử trong tác vụ này                                                             |

T01 không xác nhận chức năng ứng dụng ngoài điểm vào. Chưa kiểm xác minh UX, service worker, offline hoặc Safari máy thật của sản phẩm.

## Kiểm tra sau Phase 3

TypeScript, lint và production build đạt. 66 unit/integration tests và 10 Chromium E2E đạt. Đã chạy tạo dự án/công việc và reload, phiên Pomodoro, sửa/xóa lịch sử, export/reset/import JSON, offline tại root/subpath và cập nhật service worker không reload giữa phiên. CSV đã kiểm tra UTF-8 và an toàn công thức ở unit test, chưa mở bằng Excel thật. WebKit và máy iPhone thật vẫn chưa xác minh.

## Quality gate phát hành (21/12/2026)

| Kiểm tra                                   | Kết quả đã ghi nhận                                                                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, lint, format, production build | Đạt local (Node 24)                                                                                                                                |
| Vitest                                     | 89/89 unit/integration, 16 suites                                                                                                                  |
| V8 coverage                                | 95,52% dòng, 84,88% nhánh, toàn bộ TypeScript sản phẩm thuộc `src/**/*.ts`, không tính TSX, tệp test/setup hay thiết bị                            |
| Chromium                                   | 18/18 E2E trên mobile touch giả lập; ma trận 375×667, 390×844, 414×896, 430×932 quét sáu màn hình, không thấy tràn ngang hay console/runtime error |
| PWA                                        | Cài/cache, cold open offline, scope root và subpath, cập nhật chờ không gián đoạn, IndexedDB còn sau update                                        |
| Timer/Dữ liệu                              | Refresh, nhiều tab ghi đúng một phiên, nghỉ dài sau bốn Focus, archive/xóa project còn task/lịch sử, export/reset/restore dữ liệu bằng UI          |
| Thống kê 10.000 phiên giả lập              | 17,6 ms cho phép gom số liệu thuần trong một lần chạy local; không phải thời gian mở trang trên iPhone                                             |
| WebKit                                     | Chưa chạy local vì nguồn tải browser bị môi trường chặn. Workflow có cài và chạy WebKit                                                            |
| iPhone XS Max thật                         | PENDING MANUAL VERIFICATION                                                                                                                        |

Không có P0/P1 quan sát được trong các luồng Chromium đã chạy. Mục tiêu 90% dòng đạt cho phạm vi đo; coverage nhánh chưa đạt 90%.

### Cải tiến tuỳ chỉnh thời lượng

Đã kiểm tra nút ±5 phút, nhập phút lẻ, giới hạn 1–240, lưu 45 phút qua reload và không sửa thời gian còn lại của phiên đang tạm dừng. Test thành phần và một E2E Chromium bổ sung đã đạt.
