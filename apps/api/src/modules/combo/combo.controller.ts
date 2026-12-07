import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import {
  CreateComboDto,
  CreateComboVersionDto,
  FindComboSalesHistoryDto,
  FindCombosDto,
  UpdateComboDto,
} from './combo.dto.js';
import type { ComboExportRequest, ComboImportRequest } from './combo-excel.js';
import { ComboService } from './combo.service.js';

@ApiTags('Combos')
@ApiBearerAuth()
@Controller('combos')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class ComboController {
  constructor(private readonly comboService: ComboService) {}

  @Get()
  @Permissions('combo.read')
  @ApiOperation({ summary: 'List workspace combos' })
  findAll(@Query() query: FindCombosDto, @Req() req: RequestWithActor) {
    return this.comboService.findAll(getActorContext(req), query);
  }

  @Post('export')
  @Permissions('combo.read')
  @ApiOperation({ summary: 'Export workspace combos to Excel data' })
  exportExcel(@Body() body: ComboExportRequest, @Req() req: RequestWithActor) {
    return this.comboService.exportExcel(getActorContext(req), body);
  }

  @Post('import/preview')
  @Permissions('combo.create', 'combo.update')
  @ApiOperation({ summary: 'Preview combo Excel import' })
  previewExcelImport(@Body() body: ComboImportRequest, @Req() req: RequestWithActor) {
    return this.comboService.previewExcelImport(getActorContext(req), body);
  }

  @Post('import/commit')
  @Permissions('combo.create', 'combo.update')
  @ApiOperation({ summary: 'Commit combo Excel import' })
  commitExcelImport(@Body() body: ComboImportRequest, @Req() req: RequestWithActor) {
    return this.comboService.commitExcelImport(getActorContext(req), body);
  }

  @Get(':id/sales-history')
  @Permissions('combo.read')
  @ApiOperation({ summary: 'Get combo sales history' })
  salesHistory(
    @Param('id') id: string,
    @Query() query: FindComboSalesHistoryDto,
    @Req() req: RequestWithActor,
  ) {
    return this.comboService.salesHistory(getActorContext(req), id, query);
  }

  @Get(':id')
  @Permissions('combo.read')
  @ApiOperation({ summary: 'Get combo details and versions' })
  findOne(@Param('id') id: string, @Req() req: RequestWithActor) {
    return this.comboService.findOne(getActorContext(req), id);
  }

  @Get(':id/availability')
  @Permissions('combo.read')
  @ApiOperation({ summary: 'Calculate sellable combo quantity by branch stock' })
  availability(
    @Param('id') id: string,
    @Query('branchId') branchId: string | undefined,
    @Req() req: RequestWithActor,
  ) {
    return this.comboService.availability(getActorContext(req), id, branchId);
  }

  @Post()
  @Permissions('combo.create')
  @ApiOperation({ summary: 'Create a combo catalog entry' })
  create(@Body() dto: CreateComboDto, @Req() req: RequestWithActor) {
    return this.comboService.create(getActorContext(req), dto);
  }

  @Patch(':id')
  @Permissions('combo.update')
  @ApiOperation({ summary: 'Update a combo catalog entry' })
  update(@Param('id') id: string, @Body() dto: UpdateComboDto, @Req() req: RequestWithActor) {
    return this.comboService.update(getActorContext(req), id, dto);
  }

  @Delete(':id')
  @Permissions('combo.delete')
  @ApiOperation({ summary: 'Delete a combo catalog entry' })
  archive(@Param('id') id: string, @Req() req: RequestWithActor) {
    return this.comboService.archive(getActorContext(req), id);
  }

  @Post(':id/versions')
  @Permissions('combo.create', 'combo.update')
  @ApiOperation({ summary: 'Create an official combo version' })
  createVersion(
    @Param('id') id: string,
    @Body() dto: CreateComboVersionDto,
    @Req() req: RequestWithActor,
  ) {
    return this.comboService.createVersion(getActorContext(req), id, dto);
  }
}
