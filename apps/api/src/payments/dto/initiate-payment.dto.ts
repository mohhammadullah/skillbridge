import { IsOptional, IsString, MaxLength } from "class-validator";

export class InitiatePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public description?: string;

  /** Optional browser return origin for the isolated demo flow. Must exact-match
   *  an origin in PAYMENT_RETURN_BASE_ALLOWLIST (service-validated); anything
   *  else is rejected. Ignored by non-demo callers (omit). */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  public returnBaseUrl?: string;
}
