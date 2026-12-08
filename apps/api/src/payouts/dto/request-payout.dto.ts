import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export enum PayoutRecipientTypeDto {
  FREELANCER = "FREELANCER",
  SELLER = "SELLER",
  APPOINTMENT_PROVIDER = "APPOINTMENT_PROVIDER",
}

export class RequestPayoutDto {
  @ApiProperty({ enum: PayoutRecipientTypeDto })
  @IsEnum(PayoutRecipientTypeDto)
  public recipientType!: PayoutRecipientTypeDto;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  public amountCents!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  public currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public idempotencyKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public notes?: string;
}
