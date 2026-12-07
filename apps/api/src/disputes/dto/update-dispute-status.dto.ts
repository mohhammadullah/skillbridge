import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { DisputeStatus } from "@skillbridge/prisma";

export class UpdateDisputeStatusDto {
  @IsEnum(DisputeStatus)
  public status!: DisputeStatus;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  public resolutionNote?: string;
}
