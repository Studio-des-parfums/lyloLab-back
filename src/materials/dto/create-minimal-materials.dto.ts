import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class MinimalMaterialDto {
  @IsString()
  @MinLength(1)
  @MaxLength(191)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  casNumber?: string | null;
}

/** MP connues seulement par leur nom (et leur CAS), créées depuis un import de formule. */
export class CreateMinimalMaterialsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => MinimalMaterialDto)
  materials!: MinimalMaterialDto[];
}
