import { IsEnum, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { DisputeReason } from "@skillbridge/prisma";

export class CreateDisputeDto {
  @IsUUID()
  public orderId!: string;

  @IsEnum(DisputeReason)
  public reason!: DisputeReason;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  public description!: string;
}
