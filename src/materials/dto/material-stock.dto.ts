import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateMaterialStockDto {

  @IsOptional()
  @IsString()
  supplier?: string | null;

  @IsOptional()
  @IsString()
  location?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  stockGrams?: number | null;

  @IsOptional()
  @IsString()
  stockNote?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  pricePerKg?: number | null;

  @IsOptional()
  @IsString()
  batchNumber?: string | null;
}

export class UpdateMaterialStockDto {

  @IsOptional()
  @IsString()
  supplier?: string | null;

  @IsOptional()
  @IsString()
  location?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  stockGrams?: number | null;

  @IsOptional()
  @IsString()
  stockNote?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  pricePerKg?: number | null;

  @IsOptional()
  @IsString()
  batchNumber?: string | null;
}
