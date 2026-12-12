import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateExternalContactDto {
  @IsEmail({}, { message: 'Adresse email invalide.' })
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  name?: string | null;
}

export class UpdateExternalContactDto {
  @IsOptional()
  @IsEmail({}, { message: 'Adresse email invalide.' })
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  name?: string | null;
}
