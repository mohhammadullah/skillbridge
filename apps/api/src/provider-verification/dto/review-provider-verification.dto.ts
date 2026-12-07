import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { ProviderVerificationStatus } from "@skillbridge/prisma";

export class ReviewProviderVerificationDto {
  @IsEnum(ProviderVerificationStatus)
  public status!: ProviderVerificationStatus;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  public adminNote?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  public rejectionReason?: string;
}
