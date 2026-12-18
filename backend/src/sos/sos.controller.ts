import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { SosService } from './sos.service';

@Controller('api/sos')
export class SosController {
  constructor(private readonly sosService: SosService) {}

  @Get()
  listAll() {
    return this.sosService.listAll();
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.sosService.getById(id);
  }

  @Post()
  create(
    @Body()
    body: {
      requesterNodeId: string;
      machineName: string;
      partQuery: string;
      partCode?: string;
      category?: string;
      quantityNeeded?: number;
      urgency?: string;
      hourlyLossInr?: number;
      radiusKm?: number;
      notes?: string;
    },
  ) {
    return this.sosService.createSos(body);
  }

  @Post(':id/offer')
  submitOffer(
    @Param('id') id: string,
    @Body()
    body: {
      supplierNodeId: string;
      partId?: string;
      partName?: string;
      isCompatible?: boolean;
      settlementMode?: 'PURCHASE' | 'RETURNABLE_LOAN';
      quotedPrice: number;
      note?: string;
    },
  ) {
    return this.sosService.submitOffer(id, body);
  }

  @Post(':id/select-offer')
  selectOffer(
    @Param('id') id: string,
    @Body() body: { offerId: string },
  ) {
    return this.sosService.selectOffer(id, body.offerId);
  }

  @Post(':id/confirm')
  confirm(
    @Param('id') id: string,
    @Body()
    body: {
      supplierNodeId: string;
      partId?: string;
      partName?: string;
      settlementMode?: 'PURCHASE' | 'RETURNABLE_LOAN';
      quotedPrice: number;
      note?: string;
    },
  ) {
    return this.sosService.confirmAndHold(id, body);
  }

  @Post(':id/dispatch')
  dispatch(
    @Param('id') id: string,
    @Body()
    body: {
      pickupMode: 'SELF_RUNNER' | 'LOCAL_RIDER';
      runnerName?: string;
    },
  ) {
    return this.sosService.dispatchPickup(id, body);
  }

  @Post(':id/complete')
  complete(@Param('id') id: string, @Body() body: { otp: string }) {
    return this.sosService.completeDelivery(id, body);
  }

  @Post(':id/escalate')
  escalate(@Param('id') id: string, @Body() body: { radiusKm?: number }) {
    return this.sosService.escalateRadius(id, body?.radiusKm);
  }

  @Post(':id/return-loan')
  returnLoan(@Param('id') id: string) {
    return this.sosService.markLoanReturned(id);
  }
}
