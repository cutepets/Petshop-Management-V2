import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { SuperAdminGuard } from '../../common/security/super-admin.guard.js';
import { getActorContext } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard';
import {
  CreateProductDto,
  CreateServiceDto,
  CreateVariantDto,
  BulkUpdateProductDto,
  FindProductsDto,
  FindServicesDto,
  InventoryService,
  UpdateProductDto,
  UpdateServiceDto,
} from './inventory.service';
import type { ProductExportRequest, ProductImportRequest } from './product-excel.js';
import type { ServiceExportRequest, ServiceImportRequest } from './service-excel.js';
import { QueueService } from '../queue/queue.service';
import { SapoModePolicyService } from '../sapo/sapo-mode-policy.service.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

@ApiTags('Inventory')
@Controller('inventory')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
@ApiBearerAuth()
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly queueService: QueueService,
    private readonly sapoModePolicy: SapoModePolicyService,
  ) {}

  @Get('products')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Danh sách sản phẩm' })
  findAllProducts(@Query() query: FindProductsDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllProducts(query, req.user);
  }

  @Post('products/export')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Xuất danh sách sản phẩm ra dữ liệu Excel' })
  exportProducts(@Body() body: ProductExportRequest, @Req() req: AuthenticatedRequest) {
    const actor = getActorContext(req as any);
    void this.queueService.enqueueReportExport(
      {
        reportType: 'product_export',
        requestedBy: 'inventory.controller',
        params: {
          scope: body.scope,
          productCount: Array.isArray(body.productIds) ? body.productIds.length : 0,
          filterCount: body.filters ? Object.keys(body.filters).length : 0,
        },
      },
      actor,
    );

    return this.inventoryService.exportProducts(body);
  }

  @Post('products/import/preview')
  @Permissions('product.create', 'product.update')
  @ApiOperation({ summary: 'Xem trước import Excel sản phẩm' })
  previewProductImport(@Body() body: ProductImportRequest) {
    return this.inventoryService.previewProductImport(body);
  }

  @Post('products/import/commit')
  @Permissions('product.create', 'product.update')
  @ApiOperation({ summary: 'Thực thi import Excel sản phẩm' })
  async commitProductImport(@Body() body: ProductImportRequest, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.commitProductImport(body);
  }

  @Post('products/bulk-delete')
  @UseGuards(SuperAdminGuard)
  @Permissions('product.delete')
  @ApiOperation({ summary: 'Xóa hàng loạt sản phẩm (chi SUPER_ADMIN)' })
  async bulkRemoveProducts(@Body() body: { ids?: string[] }, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.bulkRemoveProducts(body.ids, req.user);
  }

  @Patch('products/bulk-update')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Cập nhật hàng loạt sản phẩm' })
  async bulkUpdateProducts(
    @Body() body: { ids?: string[]; updates?: BulkUpdateProductDto },
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.bulkUpdateProducts(body.ids, body.updates ?? {}, req.user);
  }

  @Get('products/:id')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Chi tiết sản phẩm' })
  findProductById(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.findProductById(id, req.user);
  }

  @Post('products')
  @Permissions('product.create')
  @ApiOperation({ summary: 'Tạo sản phẩm mới' })
  async createProduct(@Body() dto: CreateProductDto, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.createProduct(dto, req.user);
  }

  @Put('products/:id')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Cập nhật sản phẩm' })
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.updateProduct(id, dto, req.user);
  }

  @Delete('products/:id')
  @Permissions('product.delete')
  @ApiOperation({ summary: 'Xóa sản phẩm' })
  async removeProduct(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.removeProduct(id, req.user);
  }

  @Post('products/:id/restore')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Khôi phục sản phẩm' })
  async restoreProduct(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.restoreProduct(id, req.user);
  }

  @Post('products/:id/variants/batch')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Tạo nhiều phiên bản sản phẩm' })
  async batchCreateVariants(
    @Param('id') id: string,
    @Body() body: { variants: CreateVariantDto[] },
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.batchCreateVariants(id, body.variants, req.user);
  }

  @Put('products/variants/:vid')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Cập nhật phiên bản sản phẩm' })
  async updateVariant(
    @Param('vid') vid: string,
    @Body() dto: Partial<CreateVariantDto>,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.updateVariant(vid, dto, req.user);
  }

  @Delete('products/variants/:vid')
  @Permissions('product.update')
  @ApiOperation({ summary: 'Xóa phiên bản sản phẩm' })
  async removeVariant(@Param('vid') vid: string, @Req() req: AuthenticatedRequest) {
    await this.sapoModePolicy.assertLocalCatalogWriteAllowed(req.user?.workspaceId ?? '');
    return this.inventoryService.removeVariant(vid, req.user);
  }

  @Get('services')
  @Permissions('service.read')
  @ApiOperation({ summary: 'Danh sách dịch vụ' })
  findAllServices(@Query() query: FindServicesDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllServices(query, req.user);
  }

  @Post('services/export')
  @Permissions('service.read')
  @ApiOperation({ summary: 'Xuất danh sách dịch vụ ra dữ liệu Excel' })
  exportServices(@Body() body: ServiceExportRequest, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.exportServices(body, req.user);
  }

  @Post('services/import/preview')
  @Permissions('service.create', 'service.update')
  @ApiOperation({ summary: 'Xem trước import Excel dịch vụ' })
  previewServiceImport(@Body() body: ServiceImportRequest, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.previewServiceImport(body, req.user);
  }

  @Post('services/import/commit')
  @Permissions('service.create', 'service.update')
  @ApiOperation({ summary: 'Thực thi import Excel dịch vụ' })
  commitServiceImport(@Body() body: ServiceImportRequest, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.commitServiceImport(body, req.user);
  }

  @Get('services/:id')
  @Permissions('service.read')
  @ApiOperation({ summary: 'Chi tiết dịch vụ' })
  findServiceById(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.findServiceById(id, req.user);
  }

  @Post('services')
  @Permissions('service.create')
  @ApiOperation({ summary: 'Tạo dịch vụ mới' })
  createService(@Body() dto: CreateServiceDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createService(dto, req.user);
  }

  @Post('services/bulk-delete')
  @UseGuards(SuperAdminGuard)
  @Permissions('service.delete')
  @ApiOperation({ summary: 'Xóa hàng loạt dịch vụ (chi SUPER_ADMIN)' })
  bulkRemoveServices(@Body() body: { ids?: string[] }, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.bulkRemoveServices(body.ids, req.user);
  }

  @Put('services/:id')
  @Permissions('service.update')
  @ApiOperation({ summary: 'Cập nhật dịch vụ' })
  updateService(
    @Param('id') id: string,
    @Body() dto: UpdateServiceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventoryService.updateService(id, dto, req.user);
  }

  @Delete('services/:id')
  @Permissions('service.delete')
  @ApiOperation({ summary: 'Xóa dịch vụ' })
  removeService(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removeService(id, req.user);
  }

  @Post('services/:id/variants/batch')
  @Permissions('service.update')
  @ApiOperation({ summary: 'Tạo nhiều phiên bản dịch vụ' })
  batchCreateServiceVariants(
    @Param('id') id: string,
    @Body() body: { variants: CreateVariantDto[] },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventoryService.batchCreateServiceVariants(id, body.variants, req.user);
  }

  @Put('services/variants/:vid')
  @Permissions('service.update')
  @ApiOperation({ summary: 'Cập nhật phiên bản dịch vụ' })
  updateServiceVariant(
    @Param('vid') vid: string,
    @Body() dto: Partial<CreateVariantDto>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.inventoryService.updateServiceVariant(vid, dto, req.user);
  }

  @Delete('services/variants/:vid')
  @Permissions('service.update')
  @ApiOperation({ summary: 'Xóa phiên bản dịch vụ' })
  removeServiceVariant(@Param('vid') vid: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removeServiceVariant(vid, req.user);
  }

  @Get('categories')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Danh mục sản phẩm' })
  findAllCategories(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllCategories(req.user);
  }

  @Post('categories')
  @Permissions('product.create')
  createCategory(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createCategory(body, req.user);
  }

  @Put('categories/:id')
  @Permissions('product.update')
  updateCategory(@Param('id') id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.updateCategory(id, body, req.user);
  }

  @Delete('categories/:id')
  @Permissions('product.delete')
  removeCategory(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removeCategory(id, req.user);
  }

  @Get('brands')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Thương hiệu sản phẩm' })
  findAllBrands(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllBrands(req.user);
  }

  @Post('brands')
  @Permissions('product.create')
  createBrand(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createBrand(body, req.user);
  }

  @Put('brands/:id')
  @Permissions('product.update')
  updateBrand(@Param('id') id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.updateBrand(id, body, req.user);
  }

  @Delete('brands/:id')
  @Permissions('product.delete')
  removeBrand(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removeBrand(id, req.user);
  }

  @Get('units')
  @Permissions('product.read')
  @ApiOperation({ summary: 'Đơn vị tính' })
  findAllUnits(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllUnits(req.user);
  }

  @Post('units')
  @Permissions('product.create')
  createUnit(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createUnit(body, req.user);
  }

  @Put('units/:id')
  @Permissions('product.update')
  updateUnit(@Param('id') id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.updateUnit(id, body, req.user);
  }

  @Delete('units/:id')
  @Permissions('product.delete')
  removeUnit(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removeUnit(id, req.user);
  }

  @Get('price-books')
  @Permissions('product.read', 'settings.pricing_policy.manage')
  @ApiOperation({ summary: 'Bảng giá' })
  findAllPriceBooks(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.findAllPriceBooks(req.user);
  }

  @Post('price-books')
  @Permissions('settings.pricing_policy.manage')
  createPriceBook(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createPriceBook(body, req.user);
  }

  @Put('price-books/:id')
  @Permissions('settings.pricing_policy.manage')
  updatePriceBook(@Param('id') id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.updatePriceBook(id, body, req.user);
  }

  @Delete('price-books/:id')
  @Permissions('settings.pricing_policy.manage')
  removePriceBook(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.removePriceBook(id, req.user);
  }
}
