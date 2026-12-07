import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class CreateRefundDto {
  @IsInt()
  @Min(1)
  public amountCents!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  public reason?: string;
}
