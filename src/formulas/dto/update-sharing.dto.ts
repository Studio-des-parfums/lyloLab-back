import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator';
import { VISIBILITIES, type FormulaVisibility } from '../formula-access.js';

export class FormulaShareDto {
  @IsString()
  userId!: string;

  @IsBoolean()
  canEdit!: boolean;
}

export class UpdateSharingDto {
  @IsIn(VISIBILITIES)
  visibility!: FormulaVisibility;

  /** Personnes ayant accès quand la visibilité est « restricted » (ignoré sinon). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => FormulaShareDto)
  shares?: FormulaShareDto[];

  /** Nouveau propriétaire (administrateur seulement). */
  @IsOptional()
  @IsString()
  ownerId?: string;
}
