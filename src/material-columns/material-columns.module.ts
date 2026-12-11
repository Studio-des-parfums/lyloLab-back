import { Module } from '@nestjs/common';
import { MaterialColumnsController } from './material-columns.controller.js';
import { MaterialColumnsService } from './material-columns.service.js';

@Module({
  controllers: [MaterialColumnsController],
  providers: [MaterialColumnsService],
  exports: [MaterialColumnsService],
})
export class MaterialColumnsModule {}
