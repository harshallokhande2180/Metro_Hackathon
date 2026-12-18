import { Controller, Get, Post } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';

@Controller('api/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  getOverview() {
    return this.analyticsService.getDashboardStats();
  }

  @Post('reset-demo')
  resetDemo() {
    return this.analyticsService.resetDemoData();
  }
}
