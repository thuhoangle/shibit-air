# Shibit Air

Ứng dụng sức khỏe cá nhân, đọc dữ liệu từ vòng Fitbit Air qua Google Health.

Đây là dự án cá nhân, không do Fitbit hay Google làm ra và không liên kết với họ.

## Chạy trên máy

Cần Node 22.19 trở lên và [gitleaks](https://github.com/gitleaks/gitleaks) (`brew install gitleaks`).

```bash
npm ci
```

```bash
npm run setup
```

```bash
cp .dev.vars.example .dev.vars
```

```bash
npm run dev
```

App mở ở http://localhost:8797.

Với `DATA_SOURCE=sample` trong `.dev.vars`, app dùng số bịa và hiện dấu "Số liệu mẫu" ở mọi màn.

`npm run setup` bật hai hook của git. Mỗi lần clone phải chạy lại một lần, vì git không tự bật hook.

## Kiểm tra

```bash
npm run check
```

```bash
npm run test:guard
```

## Rào an toàn

Coi mọi commit, tên nhánh, mô tả PR và ảnh như đã công khai.

- **Trước khi commit và trước khi push**, `scripts/guard.sh` tìm khóa, token, địa chỉ email, đường dẫn thư mục cá nhân, file dữ liệu và file biến riêng. CI chạy lại trên toàn bộ lịch sử, cả tên nhánh và mô tả PR.
- Commit phải dùng địa chỉ noreply của GitHub. Đặt riêng cho repo này bằng `git config user.email`, lấy địa chỉ ở GitHub, Settings, Emails.
- Không đẩy thẳng lên `master`. Mọi thay đổi đi qua pull request.
- Số liệu mẫu, test và ảnh trong PR là số bịa. Không dùng số thật từ vòng, lịch hay chỗ làm.
- Khóa chỉ nằm trong Cloudflare secrets hoặc file `.dev.vars` trên máy.

Rào không đọc được nội dung ảnh, nên phải tự xem ảnh trước khi gắn vào PR.

Trước khi chuyển repo sang công khai: quét lại toàn bộ lịch sử và mọi nhánh, xem lại ảnh trong các PR, rồi hỏi chủ repo.
