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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { getRequestedBranchId } from '../../common/utils/request-branch.util.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import {
  CreateVaultCollectionDto,
  EndShiftDto,
  FindCashVaultEntriesDto,
  FindShiftSessionsDto,
  ShiftsService,
  StartShiftDto,
  UpdateShiftReviewDto,
} from './shifts.service.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

@ApiTags('Shifts')
@Controller('shifts')
@UseGuards(JwtGuard, PermissionsGuard)
@ApiBearerAuth()
export class ShiftsController {
  constructor(private readonly shiftsService: ShiftsService) {}

  private getStaffId(req: AuthenticatedRequest): string {
    const staffId = req.user?.userId;
    if (!staffId) {
      throw new UnauthorizedException('Thiếu thông tin người dùng trong token');
    }
    return staffId;
  }

  @Get('current')
  @Permissions('order.pay', 'report.cashbook')
  @ApiOperation({ summary: 'Ca POS hiện tại cua nhân viên tai chi nhánh' })
  getCurrent(@Req() req: AuthenticatedRequest) {
    return this.shiftsService.getCurrentShift(
      this.getStaffId(req),
      req.user,
      getRequestedBranchId(req),
    );
  }

  @Get()
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Danh sách ca tiền mặt để đối soát' })
  findAll(@Query() query: FindShiftSessionsDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.findShiftSessions(query, req.user, getRequestedBranchId(req));
  }

  @Post('start')
  @Permissions('order.pay', 'report.cashbook')
  @ApiOperation({ summary: 'Mở sổ đầu ca' })
  start(@Body() dto: StartShiftDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.startShift(
      dto,
      this.getStaffId(req),
      req.user,
      getRequestedBranchId(req),
    );
  }

  @Get('vault/summary')
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Tổng hợp tiền két theo chi nhánh' })
  getVaultSummary(@Query() query: FindCashVaultEntriesDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.getVaultSummary(query, req.user, getRequestedBranchId(req));
  }

  @Get('vault/ledger')
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Timeline thu/chốt tiền két theo chi nhánh' })
  findVaultLedger(@Query() query: FindCashVaultEntriesDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.findVaultEntries(query, req.user, getRequestedBranchId(req));
  }

  @Post('vault/collections')
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Quản lý thu tiền trong két chi nhánh' })
  collectVault(@Body() dto: CreateVaultCollectionDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.collectVault(
      dto,
      this.getStaffId(req),
      req.user,
      getRequestedBranchId(req),
    );
  }

  @Get(':id/summary')
  @Permissions('order.pay', 'report.cashbook')
  @ApiOperation({ summary: 'Tổng kết ca tiền mặt' })
  getSummary(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.getShiftSummary(id, this.getStaffId(req), req.user);
  }

  @Post(':id/end')
  @Permissions('order.pay', 'report.cashbook')
  @ApiOperation({ summary: 'Chốt sổ cuối ca hoặc chốt lại trong ngày' })
  end(@Param('id') id: string, @Body() dto: EndShiftDto, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.endShift(id, dto, this.getStaffId(req), req.user);
  }

  @Patch(':id')
  @Permissions('order.pay', 'report.cashbook')
  @ApiOperation({ summary: 'Quản lý cập nhật / duyệt ca tiền mặt' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateShiftReviewDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.shiftsService.updateShiftReview(id, dto, this.getStaffId(req), req.user);
  }

  @Delete(':id')
  @Permissions('report.cashbook')
  @ApiOperation({ summary: 'Admin xoá ca tiền mặt đã chốt' })
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.shiftsService.deleteShift(id, req.user);
  }
}
