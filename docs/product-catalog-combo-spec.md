# Product Catalog: Sản phẩm, Dịch vụ và Combo

> Trạng thái: Đã chốt phương án, dùng làm implementation contract
> Cập nhật: 2026-09-22
> Phạm vi: catalog, POS, order, tồn kho và workspace SaaS

## 1. Mục tiêu

Mục Sản phẩm trong ứng dụng có ba mục con:

    Sản phẩm
    ├── Sản phẩm
    ├── Dịch vụ
    └── Combo

Mục tiêu:

- Giữ nguyên trải nghiệm và cấu trúc hiện tại của Product.
- Đưa Service vào cùng một catalog nhưng không tạo tồn kho cho Service.
- Cho phép tạo Combo gồm nhiều sản phẩm/phiên bản cố định.
- Khi bán Combo, chỉ trừ tồn kho ở Product/ProductVariant thành phần.
- Hiển thị số lượng Combo tối đa có thể bán tại từng chi nhánh.
- Giữ lịch sử đơn hàng và lịch sử xuất kho ổn định khi Combo được sửa.
- Tuân thủ workspace, branch scope, RBAC và các quy tắc SaaS hiện tại.

Tài liệu này là đặc tả tính năng. Trạng thái TODO/DONE vẫn theo dõi tại
docs/implementation-master-plan.md.

## 2. Quyết định kiến trúc

### 2.1. Không hợp nhất ba loại thành một bảng Product

Giữ ba bounded context trong cùng một trải nghiệm catalog:

    Product                 Service                  Combo
      └── ProductVariant      └── ServiceVariant       └── ComboVersion
      └── BranchStock                                  ├── FixedComponent
      └── StockTransaction                            └── ComboComponent

Lý do:

- Product là hàng hóa hữu hình, có nhập kho, kiểm kho và xuất kho.
- Service là hàng hóa vô hình, không có BranchStock và không đi qua stock ledger.
- Combo là một gói bán hàng; tồn kho được suy ra từ thành phần, không có tồn kho độc lập.
- Giữ các model hiện tại giảm rủi ro cho POS, grooming, hotel, order và báo cáo.

### 2.2. Catalog shell chung

Dùng một shell và ba tab/sub-route:

    /products              Product list hiện tại
    /products/services     Service list
    /products/combos      Combo list
    /products/:id          Product detail hiện tại
    /products/services/:id Service detail
    /products/combos/:id   Combo detail/builder

Không chuyển toàn bộ Product page sang form generic. Dùng shared list/filter/permission
ở ngoài và form chuyên biệt ở trong.

### 2.3. Combo có cấu hình chính thức

Combo không có cơ chế bản nháp. Mỗi lần tạo hoặc lưu sửa sẽ ghi ngay một version chính
thức `PUBLISHED`; version chính thức trước đó chuyển thành `ARCHIVED` để bảo toàn lịch
sử đơn hàng.

- `isActive` là công tắc duy nhất quyết định Combo có xuất hiện trong luồng bán hàng.
- Đơn hàng mới dùng version chính thức hiện tại.
- Đơn hàng cũ tiếp tục tham chiếu version cũ.
- Không sửa trực tiếp component của version đã được dùng trong đơn hàng.
- Snapshot trong order vẫn bắt buộc để bảo vệ lịch sử trước thay đổi tên, SKU, giá vốn
  hoặc thông tin hiển thị.

## 3. Quy tắc nghiệp vụ đã chốt

### 3.1. Product

- Product hiện tại tiếp tục là hàng hóa có quản lý tồn.
- Product có thể có ProductVariant.
- Nếu Product có variant, Combo phải chọn đúng variant.
- Product không có variant có thể được chọn ở cấp Product.
- Số lượng bán của Product là số nguyên theo quy tắc hiện tại.
- Tồn theo chi nhánh vẫn đọc từ BranchStock.

### 3.2. Service

- Service có thông tin bán hàng gần giống Product: mã, tên, nhóm, ảnh, giá, VAT,
  thời lượng, đơn vị và variant.
- Service không tạo BranchStock.
- Service không tạo StockTransaction.
- Service không xuất hiện trong nhập kho, kiểm kho, cảnh báo tồn thấp hoặc tính tồn Combo
  ở phase đầu.
- Service grooming/hotel đặc thù vẫn giữ pricing/session flow hiện tại; catalog Service
  chỉ cung cấp lớp bán hàng chung.

### 3.3. Combo

Phase đầu chỉ cho Combo chứa Product/ProductVariant, không chứa Service. Service trong
Combo được tách thành phase riêng vì Service có lifecycle thực hiện khác Product.

Combo chỉ gồm các FixedComponent: mỗi thành phần luôn có trong mọi Combo.

Quy tắc:

- Component phải trỏ tới Product hoặc ProductVariant hợp lệ.
- Không trùng cùng một ProductVariant trong cùng version.
- Quantity component lớn hơn 0 và là số nguyên.
- Không lưu Combo không có component.
- Không lưu Combo có Product/ProductVariant inactive, deleted hoặc khác workspace.
- Khi Product có phiên bản active, bắt buộc chọn ProductVariant cuối cùng; không chọn Product gốc.
- Không tạo BranchStock cho Combo.

## 4. Công thức tồn kho Combo

### 4.1. Tồn khả dụng của thành phần

Khi tính số Combo có thể bán tại một branch:

    available(component) = max(stock - reservedStock, 0)

Nếu flow hiện tại chưa reserve stock cho order draft thì reservedStock bằng 0 và công
thức tự động trở về tồn thực tế. Không tạo cơ chế reserve mới trong phase đầu nếu chưa
có contract chung cho order reservation.

### 4.2. Combo cố định

Với mỗi component i:

    capacity(i) = floor(available(i) / quantityPerCombo(i))

Tồn Combo:

    comboAvailable = min(capacity(i))

Ví dụ bắt buộc:

    Combo gồm:
    - 1 sản phẩm A
    - 2 sản phẩm B
    - 3 sản phẩm C

    Tồn khả dụng:
    - A = 90
    - B = 10
    - C = 40

    capacity(A) = floor(90 / 1) = 90
    capacity(B) = floor(10 / 2) = 5
    capacity(C) = floor(40 / 3) = 13

    comboAvailable = min(90, 5, 13) = 5

UI phải hiển thị 5 là số Combo có thể bán. Có thể hiển thị thêm component giới hạn là B
để nhân viên biết nguyên nhân.

### 4.3. Hai lớp kiểm tra tồn

Frontend dùng availability để hiển thị và khóa số lượng. Backend vẫn tính lại trong
transaction tại thời điểm checkout/export stock.

    Read availability  -> UI hiển thị
    Create/update order -> validate version + fixed components
    Complete/export     -> aggregate components + atomic deduction

Không tin số tồn, quantity hoặc component snapshot do frontend gửi lên.

## 5. Data model đề xuất

### 5.1. Product cải tiến dần

Giữ Product và ProductVariant hiện tại. Thực hiện additive migration:

- Thêm categoryId, brandId, unitId và backfill từ field string hiện tại.
- Sau giai đoạn tương thích, chuyển filter/form sang FK.
- Chuyển SKU/barcode sang unique theo workspace, không unique toàn hệ thống.
- Chuyển attributes sang Json khi có migration contract.
- Không đổi tên hoặc xóa field legacy trong migration tạo Combo đầu tiên.

### 5.2. Service cải tiến dần

Model Service cần đồng bộ với DTO/API hiện tại. Field canonical:

    Service
    - id
    - workspaceId
    - code                 unique trong workspace
    - name
    - categoryId           nullable ở phase đầu nếu cần tương thích
    - type
    - description
    - image
    - price
    - costPrice            nullable
    - durationMinutes      nullable
    - unit
    - vat
    - isActive
    - deletedAt
    - createdAt
    - updatedAt

    ServiceVariant
    - id
    - serviceId
    - code/SKU             nullable
    - name
    - price
    - costPrice            nullable
    - durationMinutes      nullable
    - attributes           Json nullable
    - isActive
    - deletedAt

Không dùng basePrice trong DTO nếu database canonical là price. Nếu cần compatibility,
mapper chuyển basePrice -> price ở boundary và không để field lạ chạy trực tiếp vào Prisma.

### 5.3. Combo

    Combo
    - id
    - workspaceId
    - code
    - name
    - description
    - image
    - categoryId
    - isActive
    - deletedAt
    - createdAt
    - updatedAt

    ComboVersion
    - id
    - comboId
    - version                 integer tăng dần trong Combo
    - status                  PUBLISHED | ARCHIVED
    - priceMode               FIXED | FIXED_PLUS_ADJUSTMENT
    - basePrice
    - vat
    - publishedAt
    - publishedBy
    - createdAt
    - updatedAt

    ComboComponent
    - id
    - versionId
    - productId
    - productVariantId       nullable nếu Product không có variant
    - quantity
    - sortOrder

    OrderItem additions
    - comboId                nullable
    - comboVersionId         nullable

    OrderItemComponent
    - id
    - orderItemId
    - comboId
    - comboVersionId
    - productId
    - productVariantId
    - quantityPerCombo
    - quantity
    - productNameSnapshot
    - variantNameSnapshot
    - skuSnapshot
    - unitSnapshot
    - unitCostSnapshot
    - selectionGroupSnapshot  legacy nullable, không dùng trong luồng Combo active
    - createdAt

Ràng buộc database:

- Combo có workspaceId trực tiếp hoặc qua FK đã kiểm tra cùng workspace.
- Combo.code unique theo workspace.
- ComboVersion unique theo comboId và version.
- Chỉ một version PUBLISHED của mỗi Combo.
- Dùng partial unique index ở migration SQL cho version PUBLISHED; không dựa vào
  Prisma @@unique thông thường vì nó không biểu diễn điều kiện theo status.
- Component không tham chiếu Product/Variant khác workspace.
- Không cascade xóa dữ liệu đã tham chiếu bởi order; dùng archive/soft-delete.

### 5.4. Tiền và số lượng

Tính năng mới phải tuân theo workstream monetary correctness trong master plan:

- Không thêm phép tính tiền mới bằng Float nếu đã có kế hoạch chuyển đổi Decimal/minor-unit.
- Chốt một representation cho Combo price và cost snapshot trước migration.
- Quantity tồn kho vẫn là integer; chỉ dùng Decimal khi domain Product cho phép đơn vị lẻ.

## 6. API contract

### 6.1. Catalog read

    GET /catalog/items?type=PRODUCT|SERVICE|COMBO&search=&branchId=

Shape chung:

    {
      id,
      itemType,
      name,
      code,
      sku,
      price,
      image,
      isActive,
      availability
    }

availability chỉ có ý nghĩa với Product/Combo. Service trả null hoặc NOT_APPLICABLE.

API cũ vẫn giữ:

    GET /inventory/products
    GET /inventory/services

### 6.2. Combo CRUD

    GET    /combos
    POST   /combos
    GET    /combos/:id
    PUT    /combos/:id
    DELETE /combos/:id              archive/soft-delete

    POST   /combos/:id/versions       tạo version chính thức và archive version trước

    GET    /combos/:id/availability?branchId=&versionId=

Permission:

    combo.read
    combo.create
    combo.update
    combo.delete

Các endpoint ghi phải nhận actor context từ server, áp dụng workspace scope và branch
policy khi cần.

### 6.3. Order payload

    {
      "type": "combo",
      "comboId": "...",
      "comboVersionId": "...",
      "quantity": 2
    }

Server phải:

1. Xác thực Combo/version thuộc workspace.
2. Xác thực version PUBLISHED hiện tại của Combo.
3. Xác thực ProductVariant cuối cùng thuộc Product và đang hoạt động.
4. Tính lại giá bán.
5. Expand thành OrderItemComponent snapshot.
6. Không lấy component hoặc giá từ client làm nguồn sự thật.

## 7. Luồng tồn kho và order

### 7.1. Tạo order

- Thêm một OrderItem cha có type = combo.
- Tạo OrderItemComponent cho từng fixed component.
- Không trừ kho tại thời điểm đơn hàng đang soạn nếu Product hiện tại cũng chưa trừ kho.
- Có thể hiển thị cảnh báo availability nhưng không coi đó là lock tồn.

### 7.2. Complete/export stock

Trong transaction hiện tại của order:

1. Lấy Product OrderItem trực tiếp chưa xuất kho.
2. Lấy OrderItemComponent của Combo chưa xuất kho.
3. Quy đổi component qua resolveInventoryLedgerMovement để giữ behavior variant/conversion.
4. Gộp theo branchId, productId và effectiveVariantId.
5. Kiểm tra đủ tồn toàn bộ nhóm.
6. Trừ tồn bằng conditional update stock >= requiredQuantity.
7. Ghi StockTransaction cho từng component hoặc ledger movement, reference tới order/combo.
8. Nếu một component không đủ, rollback toàn bộ transaction.

Điểm tích hợp chính:

- OrderLifecycleService.completeOrder.
- OrderLifecycleService.exportStock.
- exportCompletedOrderItems.
- OrderInventoryService.deductProductBranchStock.
- OrderInventoryService.restoreProductBranchStock.

Không copy logic trừ kho mới vào controller.

### 7.3. Hủy, hoàn và đổi hàng

- Chưa xuất kho: hủy không tạo movement.
- Đã xuất kho: hoàn trả theo OrderItemComponent.quantity.
- Đổi hàng: dùng snapshot component của order gốc để hoàn; order mới dùng version hiện hành.
- Không xóa cứng Combo/version đã có OrderItemComponent.

## 8. Giao diện theo hệ thống hiện tại

### 8.1. Navigation

Giữ layout, PageContainer, DataListShell, filter panel, column panel, bulk bar và
confirmation provider hiện tại. Bổ sung sub-navigation:

    [Sản phẩm] [Dịch vụ] [Combo]

Không tạo landing page hoặc giao diện riêng phá vỡ design system hiện tại.

### 8.2. Product

Giữ Product list/detail/form hiện tại. Chỉ bổ sung tab navigation và không để
Combo/Service lọt vào bảng tồn Product.

### 8.3. Service

Reuse pattern Product:

- Data list, search, filter trạng thái và bulk archive.
- Form cơ bản và form variant.
- Price book nếu pricing layer đã hỗ trợ.
- Ẩn tồn kho, nhà cung cấp nhập hàng, tồn tối thiểu và ca kiểm kho.

### 8.4. Combo builder

Form chia theo section:

1. Thông tin chung: tên, mã, nhóm, ảnh, trạng thái.
2. Giá bán: price mode, giá cơ bản, VAT.
3. Thành phần cố định: Product/Variant và quantity.
4. Preview: tổng giá thành phần, giá Combo, chênh lệch và số Combo khả dụng theo branch.
5. Publish: validate và hiển thị lỗi trước khi publish.

Picker Product/Variant dùng search API, không tải toàn bộ catalog vào browser.

### 8.5. POS

- Bổ sung combo vào shared CartItem.
- Combo cố định thêm trực tiếp vào cart.
- Một dòng Combo hiển thị giá bán và tồn Combo.
- Thành phần hiển thị dạng expandable, không tính thành dòng bán riêng.
- Disable thanh toán nếu server kiểm tra lại thấy Combo không đủ tồn.

## 9. Module và file dự kiến

### Backend

- packages/database/prisma/schema.prisma: models, enum, constraints.
- packages/database/prisma/migrations/*_add_product_catalog_combo: migration.
- apps/api/src/modules/combo/: controller/service/module/DTO/spec.
- apps/api/src/modules/catalog/: unified catalog read/search nếu cần.
- apps/api/src/modules/inventory/: giữ Product và Service legacy.
- apps/api/src/modules/orders/domain/order-item.service.ts: validate/build Combo order item.
- apps/api/src/modules/orders/application/order-inventory.service.ts: expand/aggregate/deduct/restore.
- apps/api/src/modules/orders/application/order-lifecycle.application.ts: export Combo components.
- apps/api/src/modules/orders/application/order-lifecycle.service.ts: wire complete/export/refund.

### Frontend

- apps/web/src/app/(dashboard)/products/: sub-routes và page shell.
- apps/web/src/app/(dashboard)/products/_components/: shared tabs/list primitives.
- apps/web/src/app/(dashboard)/products/combos/: Combo list/builder.
- apps/web/src/app/(dashboard)/products/services/: Service list/form.
- apps/web/src/lib/api/catalog.api.ts hoặc combo.api.ts.
- apps/web/src/app/(dashboard)/_shared/cart/cart.builders.ts.
- packages/shared/src/types/pos.types.ts.
- apps/web/src/app/(dashboard)/pos/: catalog, combo picker, cart display.

Không đưa Combo CRUD vào InventoryService thành một khối lớn hơn. InventoryService hiện
là trung tâm Product/Service và có nhiều caller; Combo nên là module riêng.

## 10. Migration strategy

### Bước 0: Contract và dữ liệu hiện tại

- Kiểm tra Product/Variant đang có SKU, barcode, category, unit duplicate.
- Kiểm tra Service DTO/model mismatch.
- Chốt money representation trước khi tạo field giá mới.
- Không reset database production.

### Bước 1: Chuẩn hóa Service

- Expand Service model với field canonical.
- Mapper DTO cũ sang field mới.
- Backfill dữ liệu Service hiện tại.
- Test create/update/list/delete và workspace isolation.

### Bước 2: Tạo Combo schema

- Tạo Combo, ComboVersion, ComboComponent,
  OrderItemComponent.
- Thêm nullable Combo fields vào OrderItem.
- Thêm index theo workspace, combo, version, order item, product và branch lookup.
- Validate migration trên database copy.

### Bước 3: CRUD và version chính thức

- Tạo Combo và version chính thức trong cùng luồng thao tác.
- Khi sửa cấu hình, tạo version chính thức mới và archive version trước.
- Chỉ Combo `isActive = true` và version PUBLISHED hiện tại được chọn ở POS.
- Archive thay cho hard delete.

### Bước 4: Catalog UI và POS

- Thêm tab/sub-route.
- Thêm Combo builder.
- Thêm Combo vào catalog, POS và order form.

### Bước 5: Tồn kho/order

- Expand snapshot thành component.
- Tính availability theo branch.
- Aggregate và atomic deduction.
- Restore khi return/cancel sau export.

### Bước 6: Báo cáo và external integration

- Product sales report nhận diện component.
- Combo revenue/cost report.
- Export/import nếu cần vận hành.
- Sapo mapping chỉ triển khai sau khi xác định provider hỗ trợ bundle; nếu chưa,
  đánh dấu Combo local-only.

## 11. Test plan bắt buộc

### Unit

- Công thức fixed Combo.
- floor với quantity component lớn hơn 1.
- Ví dụ A=90, B=10/2, C=40/3 trả 5.
- reservedStock làm giảm availability.
- Duplicate component.
- Chọn phiên bản cuối khi Product có variants active.
- Tạo version chính thức và archive version trước khi sửa Combo.
- Snapshot không đổi sau khi Combo được sửa.

### API/integration

- Combo CRUD theo workspace.
- Không dùng Product/Variant khác workspace.
- Không lưu component inactive/deleted.
- Server không tin giá/component từ client.
- Product trực tiếp và Combo cùng dùng một Product được aggregate đúng.
- Hai checkout đồng thời không làm stock âm.
- Một component thiếu tồn làm rollback toàn bộ order export.
- Hoàn đơn trả đúng từng component.

### E2E

- Mở Product -> Dịch vụ -> Combo.
- Tạo Combo cố định và kiểm tra xuất hiện ngay trong POS.
- Tạo Combo nhiều sản phẩm cố định và thêm trên POS.
- Hiển thị tồn Combo đúng tại từng branch.
- Thanh toán thành công và kiểm tra stock Product giảm.
- Hủy/hoàn sau export và kiểm tra stock tăng lại.
- Workspace A không nhìn thấy Combo của Workspace B.

## 12. Definition of Done

- [ ] Có ba sub-route trong mục Sản phẩm, dùng layout/design system hiện tại.
- [ ] Product hiện tại không đổi behavior ngoài migration tương thích.
- [ ] Service tạo/sửa/list được với field canonical và không tạo stock.
- [ ] Combo có version chính thức PUBLISHED và version cũ ARCHIVED khi sửa.
- [ ] Combo fixed component hoạt động đúng.
- [ ] Combo bắt buộc chọn phiên bản cuối khi Product có variants active.
- [ ] Availability dùng min(floor((stock - reservedStock) / componentQuantity)).
- [ ] Ví dụ A=90, B=10, C=40 với định mức 1/2/3 hiển thị 5 Combo.
- [ ] Order lưu Combo version và component snapshot.
- [ ] Xuất kho trừ từng Product/ProductVariant trong cùng transaction.
- [ ] Hoàn trả dùng snapshot, không đọc lại Combo hiện tại.
- [ ] Không có tồn kho trực tiếp cho Service hoặc Combo.
- [ ] Workspace/branch permission và tenant isolation có test.
- [ ] API unit, integration, frontend unit và E2E pass.
- [ ] gitnexus_detect_changes được chạy trước commit code của từng phase.
- [ ] Master plan được cập nhật trạng thái sau mỗi phase; file này chỉ cập nhật khi contract thay đổi.

## 13. Các việc không làm trong phase đầu

- Không cho Service làm component của Combo.
- Không tạo tồn kho riêng cho Combo.
- Không chỉnh sửa trực tiếp version đã được dùng trong đơn hàng.
- Không triển khai dynamic price theo tổng giá Product nếu chưa có quyết định nghiệp vụ.
- Không thay toàn bộ Product/Service thành một bảng polymorphic.
- Không đồng bộ Combo sang Sapo khi chưa có contract bundle rõ ràng.
- Không thực hiện migration Float -> Decimal toàn hệ thống trong cùng migration Combo;
  chỉ chốt representation và tách thành workstream riêng.

## 14. Tài liệu tham khảo

- [Adobe Commerce Bundle Product](https://experienceleague.adobe.com/en/docs/commerce-admin/catalog/products/types/product-create-bundle)
- [Shopify ProductVariant](https://shopify.dev/docs/api/admin-graphql/latest/objects/ProductVariant)
- [commercetools Products API](https://docs.commercetools.com/api/projects/products)
- [Schema hiện tại](../packages/database/prisma/schema.prisma#L574)
- [Inventory service hiện tại](../apps/api/src/modules/inventory/inventory.service.ts#L252)
- [Order inventory hiện tại](../apps/api/src/modules/orders/application/order-inventory.service.ts#L191)
- [Order lifecycle hiện tại](../apps/api/src/modules/orders/application/order-lifecycle.service.ts#L278)
- [Cart types hiện tại](../packages/shared/src/types/pos.types.ts#L15)
