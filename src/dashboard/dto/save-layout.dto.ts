import { ArrayMaxSize, IsArray } from 'class-validator';

export class SaveLayoutDto {
  /** Blocs dans l'ordre d'affichage ; le contenu de chaque bloc est vérifié par sanitizeWidgets. */
  @IsArray()
  @ArrayMaxSize(50)
  widgets!: unknown[];
}
