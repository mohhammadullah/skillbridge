import { IsOptional, IsString, MaxLength } from "class-validator";

export class InitiatePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public description?: string;

  /** Optional browser return origin for the normal test-mode flow. Must exact-match
   *  an origin in PAYMENT_RETURN_BASE_ALLOWLIST (service-validated); anything
   *  else is rejected. Injected server-side by the web BFF; omit elsewhere. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  public returnBaseUrl?: string;
}
