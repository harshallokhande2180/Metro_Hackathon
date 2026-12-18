import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { NodesService } from './nodes.service';

@Controller('api/nodes')
export class NodesController {
  constructor(private readonly nodesService: NodesService) {}

  @Get()
  listNodes() {
    return this.nodesService.findAll();
  }

  @Get(':id')
  getNode(@Param('id') id: string) {
    return this.nodesService.findById(id);
  }

  @Post()
  registerNode(
    @Body()
    body: {
      name: string;
      type: 'factory' | 'dealer' | 'repair_shop';
      zone: string;
      address: string;
      lat?: number;
      lng?: number;
      phone: string;
      contact_person: string;
      downtime_cost_per_hour?: number;
    },
  ) {
    return this.nodesService.createNode(body);
  }
}
