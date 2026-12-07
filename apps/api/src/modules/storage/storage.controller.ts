import { Controller, Get, Param, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { StorageService } from './storage.service.js';

@ApiTags('Storage')
@Controller('storage/assets')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get(':id/content')
  @ApiOperation({ summary: 'Read a public stored asset' })
  async getAssetContent(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    const { asset, stream } = await this.storageService.getAssetContent(id, { publicOnly: true });
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(asset.originalName)}`,
    );
    return new StreamableFile(stream);
  }

  @Get('private/:id/content')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read a private stored asset inside the active workspace' })
  async getPrivateAssetContent(
    @Param('id') id: string,
    @Req() req: Request & RequestWithActor,
    @Res({ passthrough: true }) res: Response,
  ) {
    const actor = getActorContext(req);
    const { asset, stream } = await this.storageService.getAssetContent(id, {
      workspaceId: actor.workspaceId,
    });
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(asset.originalName)}`,
    );
    return new StreamableFile(stream);
  }
}
