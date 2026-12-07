import { Controller, Get, Query, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AiOAuthService } from './ai-oauth.service.js';

@Controller('ai/oauth')
export class AiOAuthController {
  constructor(private readonly oauth: AiOAuthService) {}

  @Get(':provider/callback')
  async callback(
    @Param('provider') provider: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() response: Response,
  ) {
    const result = await this.oauth.handleCallback(provider, { code, state, error });
    return response.redirect(result.redirectUrl);
  }
}
