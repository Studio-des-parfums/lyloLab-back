import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { AiService } from './ai.service.js';
import { ChatDto } from './dto/chat.dto.js';
import { IMPORT_MIME_TYPES } from './formula-extraction.js';

@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  chat(@CurrentUser() user: AuthUser, @Body() dto: ChatDto) {
    return this.aiService.chat(user.teamId, dto);
  }

  /** Voice input: transcribes an audio recording (multipart field "audio"). */
  @Post('transcribe')
  @UseInterceptors(
    // OpenAI rejects files over 25 MB.
    FileInterceptor('audio', { limits: { fileSize: 25 * 1024 * 1024 } }),
  )
  transcribe(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Aucun enregistrement audio reçu.');
    }
    return this.aiService.transcribe(user.teamId, file.buffer, file.mimetype);
  }

  /** Server-Sent Events: "delta" chunks of the message, then "done" (or "error"). */
  @Post('chat/stream')
  async chatStream(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChatDto,
    @Res() res: Response,
  ) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abort = new AbortController();
    res.on('close', () => abort.abort());

    for await (const event of this.aiService.chatStream(user.teamId, dto, abort.signal)) {
      if (abort.signal.aborted) break;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }
    res.end();
  }

  /**
   * Import de formule par l'IA : champ « text » (tableur converti, texte) et/ou fichier « file » (PDF, image).
   */
  @Post('formula-import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  importFormula(
    @UploadedFile() file: { buffer: Buffer; mimetype: string; originalname: string } | undefined,
    @Body('text') text: string | undefined,
  ) {
    if (file && !(IMPORT_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      throw new BadRequestException('Format non pris en charge : PDF, PNG, JPEG ou WebP.');
    }
    if (!file && !text?.trim()) throw new BadRequestException('Aucun fichier reçu.');
    return this.aiService.extractFormula({ text, file });
  }
}
