import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import {
  ApplyServicePrepaymentDto,
  CancelServicePrepaymentDto,
  CreateServicePrepaymentDto,
} from './dto/create-service-prepayment.dto.js';
import { ServicePrepaymentsService } from './service-prepayments.service.js';

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

@Controller('service-prepayments')
@UseGuards(JwtGuard, PermissionsGuard)
export class ServicePrepaymentsController {
  constructor(private readonly service: ServicePrepaymentsService) {}

  @Post()
  @Permissions('order.create', 'order.update', 'order.pay')
  create(@Body() dto: CreateServicePrepaymentDto, @Req() req: AuthenticatedRequest) {
    return this.service.createPrepayment({
      ...dto,
      createdBy: req.user?.userId ?? '',
    });
  }

  @Get('open')
  @Permissions('order.create', 'order.update', 'order.read.all', 'order.read.assigned')
  listOpen(
    @Query('branchId') branchId?: string,
    @Query('customerId') customerId?: string,
    @Query('petId') petId?: string,
    @Query('serviceType') serviceType?: 'HOTEL',
  ) {
    return this.service.listOpen({ branchId, customerId, petId, serviceType });
  }

  @Post(':id/apply')
  @Permissions('order.create', 'order.update', 'order.pay')
  apply(
    @Param('id') id: string,
    @Body() dto: ApplyServicePrepaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.applyToOrder({
      ...dto,
      prepaymentId: id,
      createdBy: req.user?.userId ?? null,
    });
  }

  @Post(':id/cancel')
  @Permissions('order.create', 'order.update', 'order.pay')
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelServicePrepaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancel(id, dto.note, req.user?.userId ?? null);
  }
}
