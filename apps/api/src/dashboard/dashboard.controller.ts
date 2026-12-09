import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { AuthUser } from '../common/auth';
import { CurrentUser } from '../common/current-user.decorator';
import { DashboardService } from './dashboard.service';
import { ReportQueryDto } from './dto/report-query.dto';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy số liệu tổng quan cho trang chủ' })
  summary(@CurrentUser() user: AuthUser) {
    return this.dashboardService.summary(user);
  }

  @Get('follow-ups')
  @ApiOperation({ summary: 'Việc cần chăm sóc theo tín hiệu CRM' })
  getFollowUps(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getFollowUps(user);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Lấy số liệu báo cáo chi tiết' })
  getReports(@CurrentUser() user: AuthUser, @Query() query: ReportQueryDto) {
    return this.dashboardService.getDetailedReports(user, query.period);
  }
  @Get('monthly-report')
  getMonthlyReport(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getMonthlyReport(user);
  }
}
