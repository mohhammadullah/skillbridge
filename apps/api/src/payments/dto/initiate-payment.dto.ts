import { IsOptional, IsString, MaxLength } from "class-validator";

export class InitiatePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  public description?: string;
}
