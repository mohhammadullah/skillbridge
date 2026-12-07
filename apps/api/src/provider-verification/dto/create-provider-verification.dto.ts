import { ArrayMaxSize, IsArray, IsEnum, IsOptional, IsString, IsUrl, MaxLength, MinLength } from "class-validator";
import { ProviderVerificationType } from "@skillbridge/prisma";

export class CreateProviderVerificationDto {
  @IsEnum(ProviderVerificationType)
  public type!: ProviderVerificationType;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  public fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  public businessName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  public professionalTitle?: string;

  @IsString()
  @MinLength(20)
  @MaxLength(2000)
  public bio!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  public experienceSummary!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(60, { each: true })
  public skills!: string[];

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(80, { each: true })
  public serviceCategories!: string[];

  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ["https"] })
  @MaxLength(500)
  public portfolioUrl?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ["https"] })
  @MaxLength(500)
  public profileUrl?: string;
}
