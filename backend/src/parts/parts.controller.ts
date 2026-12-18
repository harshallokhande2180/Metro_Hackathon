import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PartsService } from './parts.service';

@Controller('api/parts')
export class PartsController {
  constructor(private readonly partsService: PartsService) {}

  @Get('search')
  search(
    @Query('q') q = '',
    @Query('requesterNodeId') requesterNodeId?: string,
    @Query('category') category?: string,
    @Query('maxRadiusKm') maxRadiusKm?: string,
  ) {
    return this.partsService.searchParts({
      q,
      requesterNodeId,
      category,
      maxRadiusKm: maxRadiusKm ? Number(maxRadiusKm) : undefined,
    });
  }

  @Post('identify-photo')
  @UseInterceptors(FileInterceptor('file'))
  identifyPhoto(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Please upload a broken part photo');
    }
    return this.partsService.identifyPartPhoto(
      file.buffer,
      file.mimetype,
      file.originalname,
    );
  }

  @Get('node/:nodeId')
  getNodeInventory(@Param('nodeId') nodeId: string) {
    return this.partsService.getNodeOwnInventory(nodeId);
  }
}
