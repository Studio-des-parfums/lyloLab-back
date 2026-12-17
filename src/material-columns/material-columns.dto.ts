import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** Material fields a column can show (keys shared with the front's table). */
export const MATERIAL_COLUMN_FIELDS = [
  'mpNumber',
  'femaNumber',
  'type',
  'cas',
  'family',
  'supplier',
  'location',
  'stock',
  'ifra',
  'allergens',
  'sensation',
  'subjectivePower',
  'adjacentNote',
  'regulation',
  'freeNote',
  'visualAspect',
  'flashPoint',
  'physicochemicalState',
  'waterBase',
  'originCountries',
] as const;
export type MaterialColumnField = (typeof MATERIAL_COLUMN_FIELDS)[number];

export class CreateMaterialColumnDto {
  @IsIn(['field', 'custom'])
  kind!: 'field' | 'custom';

  /** Required for kind = "field". */
  @IsOptional()
  @IsIn(MATERIAL_COLUMN_FIELDS)
  field?: MaterialColumnField;

  /** Required for kind = "custom"; defaults to the field's name otherwise. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

export class UpdateMaterialColumnDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}

export class ReorderMaterialColumnsDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  ids!: string[];
}
