import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEnum, IsOptional, IsString, MaxLength } from "class-validator";

/** Admin resolution outcomes. PAYEE_WON releases the freeze without accounting;
 *  PAYEE_LOST records a capped debit + prorated earning reversal (never duplicating
 *  an existing refund reversal); DUPLICATE/INVALID close without accounting. */
export enum ResolveChargebackOutcome {
  UNDER_REVIEW = "UNDER_REVIEW",
  PAYEE_WON = "PAYEE_WON",
  PAYEE_LOST = "PAYEE_LOST",
  DUPLICATE = "DUPLICATE",
  INVALID = "INVALID",
}

export class ResolveChargebackDto {
  @ApiProperty({ enum: ResolveChargebackOutcome })
  @IsEnum(ResolveChargebackOutcome)
  public outcome!: ResolveChargebackOutcome;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public resolutionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public evidenceNote?: string;
}
