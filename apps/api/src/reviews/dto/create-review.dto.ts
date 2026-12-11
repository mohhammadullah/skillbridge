import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";

export class CreateReviewDto {
  // Exactly one source must be supplied (enforced again in the service):
  // a completed contract order (orderId), a completed service booking
  // (bookingId), or a delivered product order (productOrderId).
  @IsOptional()
  @IsUUID()
  public orderId?: string;

  @IsOptional()
  @IsUUID()
  public bookingId?: string;

  @IsOptional()
  @IsUUID()
  public productOrderId?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  public rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public comment?: string;
}
