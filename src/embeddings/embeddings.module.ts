import { Global, Module } from '@nestjs/common';
import { EmbeddingsService } from './embeddings.service.js';

/** Global : tout module qui écrit des sources indexées peut demander une resynchronisation. */
@Global()
@Module({
  providers: [EmbeddingsService],
  exports: [EmbeddingsService],
})
export class EmbeddingsModule {}
