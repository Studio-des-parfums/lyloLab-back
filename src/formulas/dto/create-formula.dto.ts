import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, Min, MinLength, ValidateNested, MaxLength } from 'class-validator';

/** Catégories de produits finis IFRA (51e amendement). */
export const IFRA_CATEGORY_CODES = [
  '1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12',
];

export class CreateFormulaLineDto {
  @IsString()
  materialId!: string;

  @IsNumber()
  @Min(0)
  quantity!: number;

  /** Concentration (%) de la matière telle qu'utilisée, saisie à la main. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  concentration?: number | null;

  /** Solution (%) de la matière, saisie à la main ; 0 par défaut. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  solution?: number;

  /** Substitution : matière remplacée par cette ligne. */
  @IsOptional()
  @IsString()
  replacesMaterialId?: string | null;

  @IsOptional()
  @IsString()
  replacesMaterialName?: string | null;

  /** Nom de la matière propre à cette formule ; null = nom de la bibliothèque. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string | null;

  /** Commentaire libre sur la ligne. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string | null;

  /** Quantité pesée (g), saisie à la main : base du coût. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  grams?: number | null;

  /** Lot (stock de la matière) choisi pour cette ligne : donne le prix/kg. */
  @IsOptional()
  @IsInt()
  stockId?: number | null;
}

export class CreateFormulaDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsObject()
  facets!: Record<string, number>;

  @IsObject()
  adjustments!: Record<string, number>;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFormulaLineDto)
  lines!: CreateFormulaLineDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalVolumeMl?: number | null;

  @IsOptional()
  @IsIn(IFRA_CATEGORY_CODES)
  ifraCategory?: string | null;

  @IsOptional()
  @IsIn(['draft', 'completed'])
  status?: 'draft' | 'completed';

  @IsOptional()
  @IsString()
  projectId?: string | null;

  /** Visibilité d'une nouvelle lignée (par défaut : équipe pour un client, privée sinon). Ignorée pour une version. */
  @IsOptional()
  @IsIn(['private', 'restricted', 'team'])
  visibility?: 'private' | 'restricted' | 'team';

  /** Crée une nouvelle version de cette formule (ignoré à la mise à jour). */
  @IsOptional()
  @IsString()
  versionOfId?: string;
}
