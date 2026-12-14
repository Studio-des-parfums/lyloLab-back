import { Module } from '@nestjs/common';
import { RegulationsModule } from '../regulations/regulations.module.js';
import { AiModule } from '../ai/ai.module.js';
import { MaterialsController } from './materials.controller.js';
import { MaterialsService } from './materials.service.js';
import { MaterialsImportService } from './import/materials-import.service.js';
import { MaterialsShareService } from './materials-share.service.js';

@Module({
  imports: [RegulationsModule, AiModule],
  controllers: [MaterialsController],
  providers: [MaterialsService, MaterialsImportService, MaterialsShareService],
})
export class MaterialsModule {}
