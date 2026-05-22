# ROADMAP PHÁT TRIỂN - KALODATA LAOS TREND AGENT

Tài liệu này vạch ra định hướng phát triển các giai đoạn tiếp theo cho dự án **Kalodata Laos Trend Agent**, nhằm đảm bảo tính ổn định của hệ thống trước khi mở rộng và tránh phát triển lan man.

---

## A. Trạng Thái Hiện Tại của MVP

Hiện tại, hệ thống đã hoàn thành giai đoạn MVP (Minimum Viable Product) với các chức năng cơ bản:
- **Daily Pipeline hoàn chỉnh**: Kích hoạt toàn bộ quy trình chỉ bằng một lệnh chạy duy nhất.
- **Đầu vào cấu hình linh hoạt**: Hỗ trợ tách biệt danh sách từ khóa (`keyword batch`) và bộ lọc sản phẩm (`filter preset`) ra các file cấu hình độc lập.
- **Quy trình xử lý tự động**: Tự động hóa từ khâu cào dữ liệu qua Chrome CDP, lưu trữ vào SQLite, chấm điểm đánh giá (Evaluator), gộp báo cáo xếp hạng và lọc ra 20 sản phẩm tiềm năng nhất để duyệt thủ công.
- **Giới hạn hiện tại**: Thu thập tối đa khoảng 10 sản phẩm/từ khóa (lấy trang đầu tiên, chưa chuyển trang).

---

## B. Nguyên Tắc Phát Triển

Để dự án tiến triển bền vững, toàn bộ quá trình phát triển tiếp theo phải tuân thủ các nguyên tắc sau:
1. **Ưu tiên ổn định trước khi mở rộng**: Hệ thống thu thập dữ liệu (collector) phụ thuộc vào giao diện web bên thứ ba nên rất dễ gãy. Cần đảm bảo collector chạy ổn định liên tục trước khi thêm tính năng mới.
2. **Không sửa quá nhiều phần cùng lúc**: Tách biệt rõ ràng việc nâng cấp Collector, điều chỉnh Evaluator và thay đổi Báo cáo để dễ debug.
3. **Mỗi giai đoạn phải có điều kiện hoàn thành (Pass Criteria) rõ ràng**: Chỉ chuyển giai đoạn khi giai đoạn trước đạt điều kiện pass.
4. **Không mở rộng chiều sâu cào (Collect Depth) quá sớm**: Giữ nguyên mức 10 sản phẩm/từ khóa cho đến khi daily pipeline chạy thành công liên tục nhiều ngày.

---

## C. Các Giai Đoạn Phát Triển (Phases)

```mermaid
gantt
    title Lộ trình phát triển Kalodata Laos Trend Agent
    dateFormat  YYYY-MM-DD
    section Phát triển
    Phase 1 - Ổn định MVP             :active, p1, 2026-05-22, 5d
    Phase 2 - Cải thiện cấu hình      : p2, after p1, 4d
    Phase 3 - Tăng độ sâu thu thập    : p3, after p2, 5d
    Phase 4 - Tối ưu hóa bộ lọc điểm : p4, after p3, 6d
    Phase 5 - Dashboard hiển thị      : p5, after p4, 7d
    Phase 6 - Xuất Google Sheet/Excel : p6, after p5, 5d
    Phase 7 - Lịch trình tự động      : p7, after p6, 5d
```

### Phase 1: Ổn định MVP (Stabilize MVP)
- **Mục tiêu**:
  - Chạy daily pipeline liên tục từ 3–5 lần (hàng ngày) mà không gặp lỗi kết nối hay lỗi runtime.
  - Người vận hành kiểm tra báo cáo thủ công để xác nhận tính chính xác của dữ liệu xuất ra.
  - Sửa các lỗi nhỏ phát sinh về thời gian, định dạng hoặc ghi log.
- **Điều kiện hoàn thành**:
  - `daily-pipeline` chạy thành công (Status: success) liên tục tối thiểu 3 ngày.
  - Báo cáo `manual-review-report-*.csv` xuất ra có đầy đủ dữ liệu và các cột phân hạng chính xác.

### Phase 2: Cải thiện cấu hình (Better Config)
- **Mục tiêu**:
  - Mở rộng danh mục từ khóa bằng cách thêm nhiều keyword batch cho các ngành hàng khác nhau.
  - Thiết kế thêm các filter preset phục vụ các chiến thuật lọc sản phẩm khác nhau.
- **Các bộ cấu hình mẫu cần thêm**:
  - *Keyword Batches*: `laos_beauty_safe_v1` (Mỹ phẩm an toàn), `laos_kitchen_home_v1` (Đồ dùng nhà bếp).
  - *Filter Presets*: `trend_rising_v1` (Sản phẩm tăng trưởng siêu tốc), `affiliate_content_v1` (Sản phẩm có lượng video/nhà sáng tạo làm content mạnh).

### Phase 3: Tăng độ sâu thu thập (Collection Depth Expansion)
- **Mục tiêu**:
  - Nâng cấp collector để có khả năng click chuyển trang (pagination) trên Kalodata.
  - Hỗ trợ tham số cấu hình `MAX_PRODUCTS_PER_KEYWORD` để lấy 30, 50 hoặc 100 sản phẩm/từ khóa nếu cần.
- **Lưu ý quan trọng**:
  - Task này phức tạp do giao diện Kalodata sử dụng lazy loading / virtual scroll hoặc thay đổi cấu trúc bảng.
  - **Chỉ thực hiện khi Phase 1 và Phase 2 đã chạy hoàn toàn ổn định.**

### Phase 4: Tối ưu hóa bộ đánh giá điểm (Scoring Improvement)
- **Mục tiêu**:
  - Dựa trên việc duyệt sản phẩm thực tế của team kinh doanh, đối chiếu xem các sản phẩm hệ thống chấm điểm cao/thấp có khớp với thực tế hay không.
  - Điều chỉnh các trọng số điểm xu hướng (`trend_score`), độ phù hợp Lào (`laos_fit_score`) và điểm rủi ro (`risk_score`).
  - Thêm bộ quy tắc (rule) chặn các danh mục hàng cấm/hàng khó vận chuyển sang Lào.
- **Điều kiện hoàn thành**:
  - Đánh giá phân loại `shortlist` / `watch` / `reject` phản ánh đúng 90% nhu cầu thực tế của doanh nghiệp.

### Phase 5: Giao diện Dashboard (Dashboard / Report UI)
- **Mục tiêu**:
  - Xây dựng một trang Dashboard cục bộ (HTML/JS đơn giản chạy offline hoặc Express server cục bộ).
  - Hiển thị trực quan danh sách sản phẩm tiềm năng, hình ảnh sản phẩm, điểm số chi tiết và lý do đề xuất (`reason`).
  - Hỗ trợ bộ lọc nhanh theo từ khóa, quyết định (`decision`), và mức độ ưu tiên (`priority`).

### Phase 6: Đồng bộ Google Sheet / Excel
- **Mục tiêu**:
  - Tự động xuất báo cáo manual review trực tiếp lên Google Sheets của nhóm qua Google Sheets API.
  - Thiết kế sẵn các cột trạng thái cho team vận hành thao tác:
    - `manual_decision` (Duyệt/Không duyệt)
    - `manual_note` (Ghi chú duyệt)
    - `supplier_link` (Link nhà cung cấp Trung Quốc/Thái Lan tìm được)
    - `content_angle` (Ý tưởng làm video test)
    - `test_status` (Trạng thái chạy thử nghiệm)

### Phase 7: Tự động hóa & Lịch trình (Scheduler & Automation)
- **Mục tiêu**:
  - Tự động chạy daily pipeline hàng ngày thông qua Cronjob (WSL) hoặc Windows Task Scheduler.
  - Lưu trữ và tổ chức file log hệ thống một cách khoa học.
  - Tích hợp cảnh báo lỗi: Gửi thông báo trực tiếp qua Telegram Bot hoặc Email khi phát hiện Chrome CDP mất kết nối hoặc Kalodata bị đá phiên đăng nhập/yêu cầu CAPTCHA.

---

## D. Backlog Kỹ Thuật (Technical Backlog)

Đây là các cải tiến kỹ thuật dài hạn để nâng cấp hệ thống khi quy mô dữ liệu lớn hơn:
- **Deduplicate**: Khử trùng lặp sản phẩm khi một sản phẩm xuất hiện ở nhiều từ khóa khác nhau trong cùng một batch.
- **History Tracking**: Theo dõi biến động vị trí hạng (rank), giá cả và doanh thu của sản phẩm qua các ngày.
- **Trend Comparison**: So sánh tốc độ tăng trưởng doanh số giữa các ngày để phát hiện sản phẩm đang "hot" lên đột biến.
- **API Network Capture**: Nghiên cứu bắt gói tin mạng (network interception) thay vì cào DOM trực tiếp để tăng tính ổn định của collector khi Kalodata đổi giao diện.
- **Database Migration**: Di chuyển sang PostgreSQL nếu lượng lưu trữ và truy vấn sản phẩm lịch sử vượt quá giới hạn của SQLite.
- **Alerting System**: Cảnh báo tức thời khi phát hiện sản phẩm mới tinh (launch date dưới 30 ngày) có tốc độ tăng trưởng doanh thu vượt ngưỡng.

---

## E. Các Việc KHÔNG Làm Ngay (Out of Scope / Deferred Tasks)

Để tối ưu hóa tài nguyên và thời gian, các đầu việc sau được phân loại **Không làm ngay**:
1. **Không viết crawler quá sâu**: Chỉ tập trung vào trang danh sách sản phẩm tìm kiếm `/product`, không click sâu vào từng link chi tiết sản phẩm trừ khi thực sự cần thông tin bắt buộc.
2. **Không tự động bypass CAPTCHA bằng code**: Khi gặp CAPTCHA, hệ thống sẽ dừng lại/cảnh báo để người vận hành xử lý thủ công bằng tay trên màn hình Chrome debug.
3. **Không chạy song song nhiều trình duyệt (Multi-threading)**: Việc cào song song dễ bị Kalodata quét IP và khóa tài khoản. Chỉ chạy tuần tự một trình duyệt duy nhất.
4. **Không optimize trọng số chấm điểm quá sớm**: Tránh việc ngồi sửa code scoring liên tục khi chưa có dữ liệu thực tế chạy ổn định và phản hồi từ team kinh doanh.
5. **Không nâng cấp kiến trúc hệ thống lớn (Microservices, Docker...)**: Giữ cấu trúc node script đơn giản của MVP để dễ bảo trì và vận hành nhanh.
