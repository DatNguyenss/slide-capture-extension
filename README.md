# Google Drive PDF Capture

Google Drive PDF Capture là một Chrome Extension dùng để chụp lại các trang PDF đang được hiển thị trong chế độ xem trước của Google Drive, sau đó ghép các trang đã chụp thành một file PDF mới và tải về máy.

Extension này phù hợp khi bạn cần lưu lại nội dung PDF đang được Google Drive render dưới dạng ảnh `blob:`, đặc biệt trong trường hợp trình xem trước hiển thị được nội dung nhưng thao tác tải file gốc không khả dụng.

## Tính năng

- Chạy trên Chrome Extension Manifest V3.
- Hoạt động trực tiếp trên trang `https://drive.google.com/*`.
- Tự động cuộn qua các trang trong trình xem trước PDF của Google Drive.
- Quét các ảnh trang PDF có nguồn `blob:https://drive.google.com/`.
- Chuyển từng trang thành ảnh JPEG qua Canvas.
- Ghép các ảnh thành một file PDF mới.
- Ưu tiên lấy tên file gốc đang hiển thị trên thanh tiêu đề của Google Drive.
- Không dùng thư viện CDN bên ngoài khi chạy extension.

## Cấu trúc thư mục

```text
extension/
├── manifest.json
├── background.js
├── capture.js
└── README.md
```

Trong đó:

- `manifest.json`: cấu hình Chrome Extension Manifest V3.
- `background.js`: xử lý sự kiện bấm icon extension và inject panel vào tab Google Drive.
- `capture.js`: giao diện panel nổi, logic quét ảnh, cuộn trang, tạo PDF và tải file.

## Cài đặt

1. Clone hoặc tải repository về máy.

   ```bash
   git clone https://github.com/<your-username>/<your-repository>.git
   ```

2. Mở Chrome và truy cập:

   ```text
   chrome://extensions
   ```

3. Bật `Developer mode`.

4. Chọn `Load unpacked`.

5. Chọn thư mục `extension`.

Sau khi cài đặt, icon `Google Drive PDF Capture` sẽ xuất hiện trên thanh công cụ của Chrome.

## Cách sử dụng

1. Mở một file PDF trong Google Drive bằng chế độ xem trước.
2. Bấm icon extension `Google Drive PDF Capture`.
3. Một panel nổi sẽ xuất hiện ngay trên trang Google Drive.
4. Bấm nút `Chup PDF dang mo`.
5. Đợi extension tự động cuộn qua các trang và tạo file.
6. File PDF mới sẽ được tải về máy với tên lấy từ file gốc nếu Google Drive hiển thị được tên đó.
7. Khi tải thành công, panel sẽ hiển thị tên file vừa tải trong phần lịch sử.

## Quyền sử dụng trong Chrome

Extension yêu cầu các quyền sau:

- `activeTab`: cho phép extension thao tác với tab Google Drive đang mở khi người dùng bấm nút.
- `scripting`: dùng để inject script chụp PDF vào trang hiện tại.
- `host_permissions: https://drive.google.com/*`: giới hạn extension chỉ chạy trên Google Drive.

Extension không gửi dữ liệu ra server bên ngoài. Việc xử lý ảnh và tạo PDF được thực hiện trong trình duyệt.

## Giới hạn

- File PDF tạo ra là ảnh chụp từng trang, không giữ text layer. Vì vậy nội dung trong PDF mới không thể search hoặc copy text như file PDF gốc.
- Với file nhiều trang hoặc ảnh có độ phân giải cao, quá trình tạo PDF có thể tốn RAM và mất nhiều thời gian.
- Extension chỉ hoạt động khi Google Drive render trang PDF dưới dạng ảnh `blob:https://drive.google.com/`.
- Nếu Google Drive thay đổi giao diện hoặc cơ chế render PDF, extension có thể cần được cập nhật.
- Extension không thể vượt qua các giới hạn bảo mật của trình duyệt như Same-Origin Policy hoặc nội dung nằm trong iframe không cho phép truy cập.

## Xử lý lỗi thường gặp

### Không tìm thấy ảnh PDF

Hãy thử:

- Refresh lại trang Google Drive.
- Đợi file PDF load xong hoàn toàn.
- Cuộn thủ công vài trang rồi chạy lại extension.
- Kiểm tra xem tab hiện tại có đúng là trang `drive.google.com` hay không.

### File tải về bị thiếu trang

Hãy thử:

- Chạy lại extension sau khi PDF đã load ổn định.
- Giảm zoom của Google Drive về `100%`.
- Không chuyển tab trong lúc extension đang cuộn và chụp trang.

### Tên file tải về không đúng

Extension sẽ cố lấy tên file từ nhiều nguồn trên giao diện Google Drive, ưu tiên phần tên `.pdf` đang hiển thị ở thanh trên cùng. Nếu Google Drive không cung cấp tên file rõ ràng, extension sẽ dùng tên mặc định `drive-pdf-capture.pdf`.

## Phát triển

Sau khi chỉnh sửa source code, hãy reload extension trong Chrome:

1. Vào `chrome://extensions`.
2. Tìm `Google Drive PDF Capture`.
3. Bấm nút reload.
4. Refresh lại tab Google Drive trước khi kiểm thử.

Bạn có thể kiểm tra nhanh cú pháp JavaScript bằng:

```bash
node --check popup.js
node --check capture.js
```

## Lưu ý pháp lý

Extension này chỉ nên được sử dụng với các tài liệu mà bạn có quyền truy cập, quyền lưu trữ hoặc quyền sao chép. Người dùng tự chịu trách nhiệm tuân thủ điều khoản dịch vụ của Google Drive, quy định của tổ chức và luật bản quyền áp dụng.

## License

Bạn có thể bổ sung license phù hợp cho repository, ví dụ `MIT License`, nếu muốn công khai mã nguồn cho người khác sử dụng và đóng góp.
