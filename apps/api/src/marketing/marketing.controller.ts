import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, Public } from '../common/auth';
import { CurrentUser } from '../common/current-user.decorator';
import { ConsentDto, SaveCampaignDto, StartPlaybookDto } from './marketing.dto';
import { MarketingService } from './marketing.service';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing')
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @Get('overview')
  overview(@CurrentUser() user: AuthUser) {
    return this.marketing.overview(user);
  }

  @Get('contacts')
  contacts(@CurrentUser() user: AuthUser) {
    return this.marketing.contacts(user);
  }

  @Get('engagement')
  engagement(@CurrentUser() user: AuthUser) {
    return this.marketing.engagement(user);
  }

  @Get('campaigns/:id/preflight')
  preflight(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.marketing.preflight(user, id);
  }

  @Get('campaigns/:id/report')
  campaignReport(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.marketing.campaignReport(user, id);
  }

  @Patch('contacts/:id/consent')
  setConsent(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ConsentDto) {
    return this.marketing.setConsent(user, id, dto);
  }

  @Post('playbooks/start')
  startCarePlaybook(@CurrentUser() user: AuthUser, @Body() dto: StartPlaybookDto) {
    return this.marketing.startCarePlaybook(user, dto);
  }

  @Post('campaigns')
  createCampaign(@CurrentUser() user: AuthUser, @Body() dto: SaveCampaignDto) {
    return this.marketing.createCampaign(user, dto);
  }

  @Patch('campaigns/:id')
  updateCampaign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SaveCampaignDto) {
    return this.marketing.updateCampaign(user, id, dto);
  }

  @Post('campaigns/:id/send')
  @Throttle({ default: { limit: 1, ttl: 60_000 } })
  sendCampaign(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.marketing.sendCampaign(user, id);
  }

  @Public()
  @Post('unsubscribe/:tenantId/:token')
  unsubscribe(@Param('tenantId') tenantId: string, @Param('token') token: string) {
    return this.marketing.unsubscribe(tenantId, token);
  }

  @Public()
  @Get('open/:tenantId/:token')
  async trackOpen(@Param('tenantId') tenantId: string, @Param('token') token: string, @Res() response: Response) {
    await this.marketing.recordOpen(tenantId, token);
    response.set({ 'Cache-Control': 'no-store, no-cache, must-revalidate', 'X-Content-Type-Options': 'nosniff' });
    response.type('gif').send(Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64'));
  }

  @Public()
  @Get('click/:tenantId/:token')
  async trackClick(@Param('tenantId') tenantId: string, @Param('token') token: string, @Res() response: Response) {
    const targetUrl = await this.marketing.recordClick(tenantId, token);
    response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    response.redirect(302, targetUrl);
  }
}
