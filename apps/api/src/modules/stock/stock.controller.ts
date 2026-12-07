import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { getRolePermissions, hasAnyPermission, resolvePermissions } from '@petshop/auth';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { SuperAdminGuard } from '../../common/security/super-admin.guard.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import {
  CloseReceiptDto,
  BulkUpdateReceiptDto,
  BulkUpdateStockProductDto,
  BulkUpdateSupplierDto,
  CreateReceiptDto,
  CreateReturnReceiptDto,
  CreateSupplierDto,
  FindReceiptsDto,
  FindStockProductsDto,
  PayReceiptDto,
  ReceiveReceiptDto,
  RefundSupplierReturnDto,
  StockService,
  UpdateSupplierDto,
} from './stock.service.js';
import { SapoModePolicyService } from '../sapo/sapo-mode-policy.service.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

@ApiTags('Stock')
@Controller('stock')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
@ApiBearerAuth()
export class StockController {
  constructor(
    private readonly stockService: StockService,
    private readonly sapoModePolicy: SapoModePolicyService,
  ) {}

  private getStaffId(req: AuthenticatedRequest): string {
    const staffId = req.user?.userId;
    if (!staffId) throw new UnauthorizedException('Thiếu thông tin người dùng trong token');
    return staffId;
  }

  private canViewImportCost(req: AuthenticatedRequest): boolean {
    const user = req.user;
    if (!user) return false;
    if (
      user.role === 'SUPER_ADMIN' ||
      user.role === 'ADMIN' ||
      user.permissions?.includes('FULL_BRANCH_ACCESS')
    ) {
      return true;
    }

    const permissions = resolvePermissions([
      ...(user.permissions ?? []),
      ...getRolePermissions(user.role as any),
    ]);
    return hasAnyPermission(permissions, ['stock_receipt.cost.read', 'inventory.cost.read']);
  }

  @Get('receipts')
  @Permissions('stock_receipt.read')
  @ApiOperation({ summary: 'Danh sách phiếu nhập' })
  findAllReceipts(@Query() query: FindReceiptsDto, @Req() req: AuthenticatedRequest) {
    return this.stockService.findAllReceipts(
      query,
      { includeCosts: this.canViewImportCost(req) },
      req.user,
    );
  }

  @Get('receipts/:id')
  @Permissions('stock_receipt.read')
  @ApiOperation({ summary: 'Chi tiết phiếu nhập' })
  findReceiptById(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.stockService.findReceiptById(
      id,
      { includeCosts: this.canViewImportCost(req) },
      req.user,
    );
  }

  @Post('receipts')
  @Permissions('stock_receipt.create')
  @ApiOperation({ summary: 'Tạo phiếu nhập mới' })
  async createReceipt(@Body() dto: CreateReceiptDto, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.createReceipt(dto, req.user);
  }

  @Put('receipts/:id')
  @Permissions('stock_receipt.update')
  @ApiOperation({ summary: 'Cập nhật phiếu nhập nháp' })
  async updateReceipt(
    @Param('id') id: string,
    @Body() dto: Partial<CreateReceiptDto>,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.updateReceipt(id, dto, req.user);
  }

  @Patch('receipts/bulk-update')
  @Permissions('stock_receipt.update')
  @ApiOperation({ summary: 'Cập nhật hàng loạt phiếu nhập' })
  async bulkUpdateReceipts(
    @Body() body: { ids?: string[]; updates?: BulkUpdateReceiptDto },
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.bulkUpdateReceipts(body.ids, body.updates ?? {}, req.user);
  }

  @Post('receipts/bulk-delete')
  @UseGuards(SuperAdminGuard)
  @Permissions('stock_receipt.cancel')
  @ApiOperation({ summary: 'Xóa hàng loạt phiếu nhập (chi SUPER_ADMIN)' })
  async bulkDeleteReceipts(@Body() body: { ids?: string[] }, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.bulkDeleteReceipts(body.ids, req.user);
  }

  @Patch('receipts/:id/pay')
  @Permissions('stock_receipt.pay')
  @ApiOperation({ summary: 'Thanh toán phiếu nhập' })
  payReceipt(
    @Param('id') id: string,
    @Body() dto: PayReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.stockService.payReceipt(id, this.getStaffId(req), dto, req.user);
  }

  @Post('receipts/:id/payments')
  @Permissions('stock_receipt.pay')
  @ApiOperation({ summary: 'Tạo đợt thanh toán cho phiếu nhập' })
  createReceiptPayment(
    @Param('id') id: string,
    @Body() dto: PayReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.stockService.payReceipt(id, this.getStaffId(req), dto, req.user);
  }

  @Post('suppliers/:supplierId/payments')
  @Permissions('stock_receipt.pay')
  @ApiOperation({ summary: 'Tạo thanh toán NCC độc lập hoặc trả trước' })
  createSupplierPayment(
    @Param('supplierId') supplierId: string,
    @Body() dto: PayReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.stockService.createSupplierPayment(
      supplierId,
      this.getStaffId(req),
      dto,
      null,
      req.user,
    );
  }

  @Patch('receipts/:id/cancel')
  @Permissions('stock_receipt.cancel')
  @ApiOperation({ summary: 'Hủy phiếu nhập' })
  async cancelReceipt(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.cancelReceipt(id, req.user);
  }

  @Patch('receipts/:id/receive')
  @Permissions('stock_receipt.receive')
  @ApiOperation({ summary: 'Nhận hàng vào kho' })
  async receiveReceipt(
    @Param('id') id: string,
    @Body() dto: ReceiveReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.receiveReceipt(id, dto, this.getStaffId(req), req.user);
  }

  @Post('receipts/:id/receivings')
  @Permissions('stock_receipt.receive')
  @ApiOperation({ summary: 'Ghi nhận một đợt nhập hàng cho phiếu nhập' })
  async createReceiptReceiving(
    @Param('id') id: string,
    @Body() dto: ReceiveReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.receiveReceipt(id, dto, this.getStaffId(req), req.user);
  }

  @Post('receipts/:id/close')
  @Permissions('stock_receipt.update')
  @ApiOperation({ summary: 'Chốt thiếu phiếu nhập' })
  async closeReceipt(
    @Param('id') id: string,
    @Body() dto: CloseReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.shortCloseReceipt(id, dto, req.user);
  }

  @Post('receipts/:id/returns')
  @Permissions('stock_receipt.return')
  @ApiOperation({ summary: 'Trả hàng cho nhà cung cấp' })
  async returnReceipt(
    @Param('id') id: string,
    @Body() body: CreateReturnReceiptDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.returnReceipt(id, body, this.getStaffId(req), req.user);
  }

  @Post('returns/:id/refunds')
  @Permissions('stock_receipt.return')
  @ApiOperation({ summary: 'Ghi nhận NCC hoàn tiền sau khi trả hàng' })
  refundSupplierReturn(
    @Param('id') id: string,
    @Body() dto: RefundSupplierReturnDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.stockService.refundSupplierReturn(id, this.getStaffId(req), dto, req.user);
  }

  @Get('transactions/:productId')
  @Permissions('stock_receipt.read')
  @ApiOperation({ summary: 'Lịch sử giao dịch kho của sản phẩm' })
  getTransactions(
    @Param('productId') productId: string,
    @Query('variantId') variantId?: string,
    @Query('variantScope') variantScope?: 'base',
    @Query('branchId') branchId?: string,
    @Req() req?: AuthenticatedRequest,
  ) {
    return this.stockService.getTransactionsByProduct(
      productId,
      variantId,
      branchId,
      variantScope,
      req?.user,
    );
  }

  @Get('suggestions')
  @Permissions('stock_receipt.read')
  @ApiOperation({ summary: 'Gợi ý nhập hàng' })
  getSuggestions(@Req() req: AuthenticatedRequest) {
    return this.stockService.getLowStockSuggestions(req.user);
  }

  @Get('products')
  @Permissions('stock_receipt.read')
  @ApiOperation({ summary: 'Danh sach tồn kho tong hop' })
  findInventoryProducts(@Query() query: FindStockProductsDto, @Req() req: AuthenticatedRequest) {
    return this.stockService.findInventoryProducts(query, req.user);
  }

  @Patch('products/bulk-update')
  @Permissions('stock_receipt.update')
  @ApiOperation({ summary: 'Cập nhật hàng loạt tồn kho' })
  async bulkUpdateStockProducts(
    @Body() body: { ids?: string[]; updates?: BulkUpdateStockProductDto },
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.stockService.bulkUpdateStockProducts(body.ids, body.updates ?? {}, req.user);
  }

  @Get('suppliers')
  @Permissions('supplier.read')
  @ApiOperation({ summary: 'Danh sách nhà cung cấp' })
  findAllSuppliers(@Req() req: AuthenticatedRequest): Promise<any> {
    return this.stockService.findAllSuppliers(req.user);
  }

  @Get('suppliers/:id')
  @Permissions('supplier.read')
  @ApiOperation({ summary: 'Chi tiết nhà cung cấp' })
  findSupplierById(@Param('id') id: string, @Req() req: AuthenticatedRequest): Promise<any> {
    return this.stockService.findSupplierById(id, req.user);
  }

  @Post('suppliers')
  @Permissions('supplier.create')
  @ApiOperation({ summary: 'Tạo nhà cung cấp mới' })
  createSupplier(@Body() dto: CreateSupplierDto, @Req() req: AuthenticatedRequest): Promise<any> {
    return this.stockService.createSupplier(dto, req.user);
  }

  @Put('suppliers/:id')
  @Permissions('supplier.update')
  @ApiOperation({ summary: 'Cập nhật nhà cung cấp' })
  updateSupplier(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.stockService.updateSupplier(id, dto, req.user);
  }

  @Patch('suppliers/bulk-update')
  @Permissions('supplier.update')
  @ApiOperation({ summary: 'Cập nhật hàng loạt nhà cung cấp' })
  bulkUpdateSuppliers(
    @Body() body: { ids?: string[]; updates?: BulkUpdateSupplierDto },
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.stockService.bulkUpdateSuppliers(body.ids, body.updates ?? {}, req.user);
  }

  @Post('suppliers/bulk-delete')
  @UseGuards(SuperAdminGuard)
  @Permissions('supplier.delete')
  @ApiOperation({ summary: 'Xóa hàng loạt nhà cung cấp (chi SUPER_ADMIN)' })
  bulkDeleteSuppliers(
    @Body() body: { ids?: string[] },
    @Req() req: AuthenticatedRequest,
  ): Promise<any> {
    return this.stockService.bulkDeleteSuppliers(body.ids, req.user);
  }
}
