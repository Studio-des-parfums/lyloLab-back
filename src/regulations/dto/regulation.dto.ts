import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsNumber,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const REGULATION_STATUSES = ['in_force', 'upcoming', 'proposal'] as const;

export class RegulationLinkDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsUrl({ require_protocol: true }, { message: 'Lien de source invalide (https://…)' })
  url!: string;
}

export class UpdateRegulationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  continent?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsIn(REGULATION_STATUSES)
  status?: (typeof REGULATION_STATUSES)[number];

  /** Date from which it applies; null clears it. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  effectiveFrom?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RegulationLinkDto)
  links?: RegulationLinkDto[];
}

export class CreateRegulationDto extends UpdateRegulationDto {
  @IsString()
  @MinLength(1)
  declare name: string;
}

export class UpsertEntryDto {
  @IsUUID()
  materialId!: string;

  /** Maximum % in the formula; null bans the material. */
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  @Max(100)
  maxPercent!: number | null;

  @IsOptional()
  @IsString()
  note?: string;
}
