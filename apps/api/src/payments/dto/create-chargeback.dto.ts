import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from "class-validator";

/** Admin-recorded provider chargeback (manual ops entry; no gateway API is called).
 *  Amounts/currency are validated server-side against the persisted payment. */
export class CreateChargebackDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  public paymentId!: string;

  @ApiProperty({ description: "Disputed amount in minor units (never exceeds the payment amount)" })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  public amountCents!: number;

  @ApiPropertyOptional({ description: "Provider event identifier for idempotent recording" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  public providerEventId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public providerReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public evidenceNote?: string;
}
