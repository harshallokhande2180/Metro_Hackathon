import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IngestionService, ParsedPartCandidate } from './ingestion.service';

@Controller('api/ingestion')
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Post('parse-file')
  @UseInterceptors(FileInterceptor('file'))
  async parseFile(
    @UploadedFile() file: Express.Multer.File,
    @Body('nodeId') nodeId?: string,
    @Body('autoCommit') autoCommit?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Please upload a CSV, Excel, or image file');
    }

    const ext = (file.originalname.split('.').pop() || '').toLowerCase();
    const isSpreadsheet = ['xlsx', 'xls', 'csv'].includes(ext);
    const isImage =
      file.mimetype.startsWith('image/') ||
      ['png', 'jpg', 'jpeg', 'webp'].includes(ext);

    let parsed;
    let sourceType: 'excel' | 'ocr_photo' = 'excel';

    if (isSpreadsheet) {
      parsed = this.ingestionService.parseSpreadsheet(
        file.buffer,
        file.originalname,
      );
      sourceType = 'excel';
    } else if (isImage) {
      parsed = await this.ingestionService.parseRegisterPhoto(
        file.buffer,
        file.mimetype,
        file.originalname,
      );
      sourceType = 'ocr_photo';
    } else {
      // Fallback: treat as plain text stock list
      const text = file.buffer.toString('utf-8');
      parsed = {
        engine_used: 'Plain Text Register Parser',
        items: this.ingestionService.parseRawStockText(text),
        filename: file.originalname,
      };
    }

    let committed = null;
    if (autoCommit === 'true' && nodeId && parsed.items.length > 0) {
      committed = this.ingestionService.commitImportedItems({
        nodeId,
        items: parsed.items,
        sourceType,
        filename: file.originalname,
        engineUsed: parsed.engine_used,
      });
    }

    return {
      ...parsed,
      sourceType,
      committed,
    };
  }

  @Post('parse-text')
  parseText(
    @Body()
    body: {
      rawText: string;
      nodeId?: string;
      autoCommit?: boolean;
    },
  ) {
    if (!body.rawText || !body.rawText.trim()) {
      throw new BadRequestException('rawText is required');
    }
    const items = this.ingestionService.parseRawStockText(body.rawText);
    let committed = null;
    if (body.autoCommit && body.nodeId && items.length > 0) {
      committed = this.ingestionService.commitImportedItems({
        nodeId: body.nodeId,
        items,
        sourceType: 'whatsapp_text',
        filename: 'WhatsApp / Register Paste',
        engineUsed: 'WhatsApp / SMS Stock Line Parser',
      });
    }
    return {
      engine_used: 'WhatsApp / SMS Stock Line Parser',
      sourceType: 'whatsapp_text',
      items,
      committed,
    };
  }

  @Post('commit')
  commit(
    @Body()
    body: {
      nodeId: string;
      items: ParsedPartCandidate[];
      sourceType: 'excel' | 'ocr_photo' | 'whatsapp_text';
      filename: string;
      engineUsed: string;
    },
  ) {
    return this.ingestionService.commitImportedItems(body);
  }

  @Get('logs')
  logs() {
    return this.ingestionService.getIngestionLogs();
  }
}
