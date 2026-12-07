import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, Roles } from '../common/auth';
import { CurrentUser } from '../common/current-user.decorator';
import { TenantsService } from './tenants.service';
import { UpdateTenantDto } from './dto/update-tenant.dto';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly tenantsService: TenantsService,
  ) {}

  @Get('me')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.tenantsService.getProfile(user);
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateTenantDto) {
    return this.tenantsService.updateProfile(user, dto);
  }

  @Post('me/test-email')
  @Roles('admin')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async testEmail(@CurrentUser() user: AuthUser, @Body() body: UpdateTenantDto) {
    return this.tenantsService.testEmail(user, body);
  }
}
