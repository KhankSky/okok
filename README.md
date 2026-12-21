# FocusFlow

Ứng dụng PWA quản lý thời gian tập trung, công việc, dự án và lịch sử năng suất. Thiết kế để dùng cá nhân trên iPhone XS Max, không cần tài khoản hay máy chủ ứng dụng. Xem [tiến độ](docs/PROGRESS.md) để biết chức năng nào đã được thực hiện; đây chưa phải bản phát hành.

## Phát triển trên Windows

Cần Git và Node.js 22.22.2 hoặc 24.15 trở lên; dự án được kiểm tra với Node 24.

```powershell
npm ci
npm run dev
```

Mở URL Vite in ra. Chạy kiểm tra:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

E2E chạy với production build. Nếu đã có Chromium cài sẵn và được phép dùng, đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE` thành đường dẫn tuyệt đối rồi dùng `npm run test:e2e -- --project=chromium-mobile`. Kiểm thử này không phải xác minh Safari trên iPhone.

## Tài liệu

- [Kế hoạch](docs/PROJECT_PLAN.md) · [Tiến độ](docs/PROGRESS.md) · [Bàn giao](docs/HANDOFF.md)
- [Kiến trúc](docs/ARCHITECTURE.md) · [Dữ liệu](docs/DATABASE.md) · [Nghiệp vụ](docs/BUSINESS_RULES.md)
- [Quyết định](docs/DECISIONS.md) · [Kiểm thử](docs/TEST_REPORT.md) · [Vấn đề đã biết](docs/KNOWN_ISSUES.md) · [Triển khai](docs/DEPLOYMENT.md)
