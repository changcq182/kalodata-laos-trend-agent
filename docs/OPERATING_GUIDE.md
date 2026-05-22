# HƯỚNG DẪN VẬN HÀNH MVP - KALODATA LAOS TREND AGENT

Tài liệu này hướng dẫn chi tiết cách vận hành, cấu hình và khắc phục sự cố cho hệ thống **Kalodata Laos Trend Agent**.

---

## A. Tổng Quan Hệ Thống

### Mục tiêu hệ thống
Tự động hóa quy trình thu thập dữ liệu sản phẩm bán chạy trên Kalodata thị trường Thái Lan (TH), đánh giá mức độ phù hợp với thị trường Lào (giá bán, kích thước, khối lượng vận chuyển, rủi ro bản quyền/an toàn thực phẩm) và xuất báo cáo chọn lọc các sản phẩm tiềm năng nhất phục vụ cho việc kinh doanh/dropshipping tại Lào.

### Luồng xử lý dữ liệu (Data Pipeline Flow)
```mermaid
graph TD
    A[Kalodata /product] -->|Chrome CDP & Playwright| B[Apply Filter Preset]
    B -->|Search Keyword Batch| C[Parsed Products]
    C -->|Save to| D[SQLite database]
    D -->|Evaluate Metrics| E[Evaluator scoring & decisions]
    E -->|Consolidate| F[Batch Ranking Report JSON/CSV]
    F -->|Filter & Prioritize| G[Manual Review Report JSON/CSV]
    G -->|Execution logs| H[Daily Pipeline Summary]
```

---

## B. Điều Kiện Trước Khi Chạy (Prerequisites)

Để hệ thống chạy mượt mà không gặp lỗi kết nối, bạn cần đảm bảo các điều kiện sau:

1. **Chrome/CloakBrowser hoạt động với CDP port**:
   - Trình duyệt Chrome trên máy Windows phải được mở ở chế độ Debugging Port `9222`.
   - Lệnh mở Chrome qua PowerShell/CMD:
     ```powershell
     chrome.exe --remote-debugging-port=9222 --user-data-dir="C:\Users\Com\AppData\Local\Google\Chrome\User Data\Default"
     ```

2. **Đã Login Kalodata**:
   - Đảm bảo bạn đã đăng nhập tài khoản Kalodata thành công trên trình duyệt đang mở ở port 9222.
   - Thử vào trang sản phẩm của Kalodata (ví dụ: `https://www.kalodata.com/product`) để xác nhận không bị yêu cầu đăng nhập lại.

3. **Môi trường WSL ở đúng thư mục dự án**:
   - Truy cập vào repo dự án trong WSL:
     ```bash
     cd ~/projects/production/kalodata-laos-trend-agent
     ```

---

## C. Lệnh Chạy Chính (Main Run Command)

Để kích hoạt toàn bộ quy trình từ đầu đến cuối (thu thập, lưu trữ, đánh giá, gộp báo cáo và tạo danh sách review thủ công), hãy chạy lệnh:

```bash
KEYWORD_BATCH=laos_home_lifestyle_v1 PRESET_NAME=laos_safe_product_v0 npm run daily-pipeline
```

- **`KEYWORD_BATCH`**: Nhóm từ khóa cần chạy (mặc định: `laos_home_lifestyle_v1`).
- **`PRESET_NAME`**: Preset bộ lọc sản phẩm trên Kalodata (mặc định: `laos_safe_product_v0`).

---

## D. Các File Báo Cáo Quan Trọng

Sau khi pipeline hoàn tất, các báo cáo sẽ được xuất tại thư mục `data/exports/` với cấu trúc tên file kèm timestamp:

| File Name Pattern | Định dạng | Mô tả |
| :--- | :--- | :--- |
| `daily-pipeline-summary-<timestamp>.json` | JSON | Log tổng hợp trạng thái chạy, thời gian và đường dẫn của toàn bộ file output trong ngày. |
| `keyword-batch-summary-<timestamp>.json` | JSON | Trạng thái chi tiết của từng từ khóa trong batch (success/failed, số lượng sản phẩm cào được, run_id). |
| `batch-product-ranking-<timestamp>.csv` / `.json` | CSV, JSON | Danh sách toàn bộ sản phẩm đã qua đánh giá của các run thành công, sắp xếp theo `decision` (shortlist > watch > reject) và `final_score` giảm dần. |
| `manual-review-report-<timestamp>.csv` / `.json` | CSV, JSON | **Báo cáo quan trọng nhất**. Chỉ lọc tối đa 20 sản phẩm tiềm năng nhất (shortlist hoặc watch), thêm phân hạng mức độ ưu tiên (`manual_review_priority`) và gợi ý hành động cụ thể để duyệt thủ công. |

---

## E. Cách Chỉnh Sửa Keyword Batch

Danh sách từ khóa chạy hàng ngày được quản lý tại file:
`src/config/product-keyword-batches.js`

### Cấu trúc cấu hình:
```javascript
export const KEYWORD_BATCHES = {
  laos_home_lifestyle_v1: [
    { keyword: "กระเป๋า", note: "túi" },
    { keyword: "พัดลม", note: "quạt" },
    { keyword: "กล่องเก็บ của", note: "hộp đựng đồ" },
    ...
  ]
};
```

### Hướng dẫn chỉnh sửa:
- Để thêm từ khóa mới, chỉ cần thêm một object mới `{ keyword: "từ khóa tiếng Thái", note: "mô tả tiếng Việt" }` vào mảng của batch tương ứng.
- **Lưu ý quan trọng**: Trường `keyword` bắt buộc phải sử dụng **tiếng Thái** để Kalodata tìm kiếm chính xác sản phẩm trên sàn TikTok Shop Thái Lan. Note có thể ghi tiếng Việt để phục vụ hiển thị báo cáo.

---

## F. Cách Chỉnh Sửa Filter Preset

Cấu hình bộ lọc sản phẩm trên giao diện Kalodata được quản lý tại:
`src/config/product-filter-presets.js`

### Preset mặc định hiện tại (`laos_safe_product_v0`):
- **Lượt bán (Sales)**: `50` đến `10000` (giới hạn để tìm sản phẩm có doanh số ổn định nhưng tránh các sản phẩm quá bão hòa).
- **Tỉ lệ tăng trưởng doanh thu (Revenue Growth Rate)**: `>30%`.
- Không áp dụng giới hạn Đơn giá bình quân và Tỷ lệ chuyển đổi nhà sáng tạo để giữ tệp kết quả rộng mở.

### Cách chỉnh sửa:
Bạn có thể cập nhật trực tiếp khoảng trị số `min`/`max` hoặc regex của bộ lọc tương ứng trong file cấu hình. Ví dụ để nâng mức lượt bán tối thiểu lên 100:
```javascript
{
  name: "Lượt bán",
  regex: /^(Lượt bán|Sales)$/,
  min: 100, // đổi từ 50 thành 100
  max: 10000,
  option: null
}
```

---

## G. Các Lệnh Kiểm Tra Riêng (Sub-commands)

Bạn có thể chạy độc lập từng bước để kiểm tra logic hoặc sửa lỗi:

1. **Chạy thử cào dữ liệu cho 1 từ khóa cụ thể**:
   ```bash
   SEARCH_KEYWORD="กระเป๋า" PRESET_NAME=laos_safe_product_v0 npm run apply-product-filter-preset
   ```

2. **Chạy batch từ khóa (chưa gộp báo cáo)**:
   ```bash
   KEYWORD_BATCH=laos_home_lifestyle_v1 PRESET_NAME=laos_safe_product_v0 npm run run-keyword-batch
   ```

3. **Gộp dữ liệu từ SQLite và xuất bảng xếp hạng**:
   ```bash
   npm run export-batch-ranking
   ```

4. **Tạo báo cáo review thủ công từ bảng xếp hạng mới nhất**:
   ```bash
   npm run export-manual-review-report
   ```

---

## H. Cách Xử Lý Lỗi Thường Gặp (Troubleshooting)

### 1. CDP mất kết nối (CDP Connection Lost)
- **Biểu hiện**: Lỗi `Failed to connect to Chrome via CDP`.
- **Cách sửa**: Kiểm tra lại xem Chrome trên Windows đã được bật đúng port 9222 chưa. Bạn có thể kiểm tra bằng cách mở trình duyệt khác truy cập `http://localhost:9222/json`. Nếu không vào được, hãy tắt hết Chrome đang chạy ngầm trong Task Manager và chạy lại lệnh mở Chrome debug.

### 2. Kalodata chưa login hoặc bị đá phiên
- **Biểu hiện**: Collector chạy nhưng không thấy dữ liệu hoặc bị redirect về trang chủ/trang login.
- **Cách sửa**: Truy cập tab Chrome debug, đăng nhập lại tài khoản Kalodata của bạn rồi bấm thử F5 xem trang `/product` có hiển thị bảng dữ liệu không.

### 3. Xuất hiện CAPTCHA / Checkpoint
- **Biểu hiện**: Kalodata hiển thị slide xác minh hoặc chặn không cho thao tác.
- **Cách sửa**: Bật màn hình Chrome debug lên, tự dùng chuột hoàn thành slider xác minh/CAPTCHA bằng tay, sau đó pipeline sẽ có thể tiếp tục chạy hoặc bạn hãy khởi động lại lệnh chạy batch.

### 4. Giao diện thay đổi dẫn đến không áp dụng được bộ lọc
- **Biểu hiện**: Lỗi timeout khi click/điền input bộ lọc (báo lỗi click preset filter fail).
- **Cách sửa**: Cần cập nhật lại selector hoặc regex tương ứng trong file preset config `src/config/product-filter-presets.js` hoặc file logic collector để khớp với giao diện mới của Kalodata.

### 5. Số lượng sản phẩm cào được quá thấp
- **Biểu hiện**: Products parsed = 0 hoặc 1 đối với nhiều từ khóa.
- **Cách sửa**: Có thể do từ khóa quá ngách hoặc bộ lọc preset quá chặt (ví dụ: yêu cầu tăng trưởng doanh thu > 30% trong khi các sản phẩm đang đi ngang). Hãy thử nới lỏng bộ lọc tăng trưởng hoặc giảm lượt bán tối thiểu.

### 6. Không có sản phẩm nào lọt vào shortlist
- **Biểu hiện**: `shortlist_count` trong báo cáo bằng 0.
- **Giải thích**: Đây là hiện tượng bình thường do tiêu chí shortlist của hệ thống được lập trình khá khắt khe để đảm bảo an toàn tuyệt đối khi bán tại Lào (Điểm đánh giá >= 65, Phù hợp Lào >= 70, Rủi ro <= 30).
- **Cách xử lý**: Tập trung duyệt thủ công các sản phẩm nằm trong danh sách **Watch** thông qua file `manual-review-report-*.csv` để lựa chọn sản phẩm phù hợp.

---

## I. Backlog (Các Tính Năng Chưa Phát Triển)

Hệ thống hiện tại đang ở giai đoạn MVP, dưới đây là các backlog ưu tiên cho phiên bản tiếp theo:

1. **Lấy >10 sản phẩm/keyword**: Nâng cấp collector hỗ trợ click phân trang (next page) để lấy thêm nhiều sản phẩm hơn.
2. **Dashboard HTML trực quan**: Thay vì đọc file JSON/CSV, tạo một trang web dashboard cục bộ để xem sản phẩm, có hình ảnh và biểu đồ trực quan.
3. **Scheduler tự chạy hằng ngày**: Cấu hình Cronjob tự động chạy daily pipeline vào lúc 0h hàng ngày.
4. **Google Sheet Export**: Tự động đồng bộ báo cáo manual review trực tiếp lên Google Drive/Google Sheets để nhóm kinh doanh tiện thao tác và đánh dấu trạng thái.
5. **Thêm nhiều filter preset**: Tạo thêm các preset bộ lọc phục vụ cho các chiến dịch/ngành hàng khác nhau (Ví dụ: giá rẻ, siêu tăng trưởng, hàng gia dụng nặng).
6. **Thêm nhiều keyword batch**: Phân chia từ khóa theo từng ngành riêng biệt (Thời trang, Gia dụng, Điện tử, Mỹ phẩm).
