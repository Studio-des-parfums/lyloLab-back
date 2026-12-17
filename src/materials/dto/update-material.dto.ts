import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

/** Naturalité d'une matière ; « accord » n'en fait pas partie (il se déduit de l'origine). */
export const MATERIAL_NATURES = ['natural', 'organic', 'nature_identical', 'synthetic'] as const;
export type MaterialNature = (typeof MATERIAL_NATURES)[number];

export class UpdateMaterialDto {
  /** Values of the team's custom columns, by column id; null or "" clears one. */
  @IsOptional()
  @IsObject()
  customFields?: Record<string, string | null>;

  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  /** Individual MP number; empty clears it. */
  @IsOptional()
  @IsString()
  mpNumber?: string | null;

  @IsOptional()
  @IsString()
  casNumber?: string | null;

  @IsOptional()
  @IsString()
  femaNumber?: string | null;

  @IsOptional()
  @IsString()
  family?: string | null;

  @IsOptional()
  @IsString()
  sensation?: string | null;

  @IsOptional()
  @IsNumber()
  weight?: number | null;

  @IsOptional()
  @IsNumber()
  subjectivePower?: number | null;

  @IsOptional()
  @IsObject()
  descriptors?: Record<string, number>;

  @IsOptional()
  @IsIn(['natural', 'synthetic'])
  origin?: 'natural' | 'synthetic';

  @IsOptional()
  @IsIn(MATERIAL_NATURES)
  nature?: MaterialNature | null;

  @IsOptional()
  @IsString()
  ifraCat4?: string | null;

  @IsOptional()
  @IsString()
  cosmeticRegulation?: string | null;

  @IsOptional()
  @IsString()
  allergens?: string | null;

  @IsOptional()
  @IsString()
  flavor?: string | null;

  @IsOptional()
  @IsString()
  flavorRestriction?: string | null;

  @IsOptional()
  @IsString()
  adjacentNote?: string | null;

  @IsOptional()
  @IsString()
  regulation?: string | null;

  @IsOptional()
  @IsString()
  freeNote?: string | null;

  @IsOptional()
  @IsString()
  visualAspect?: string | null;

  @IsOptional()
  @IsString()
  flashPoint?: string | null;

  @IsOptional()
  @IsString()
  physicochemicalState?: string | null;

  @IsOptional()
  @IsBoolean()
  waterBase?: boolean | null;

  @IsOptional()
  @IsObject()
  regulatory?: Record<string, unknown> | null;

  /** Countries or regions of origin (names of the countries table). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  originCountries?: string[] | null;
}
