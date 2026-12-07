import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { ReportReason, ReportTargetType } from "@skillbridge/prisma";

export class CreateReportDto {
  @IsEnum(ReportTargetType)
  public targetType!: ReportTargetType;

  @IsUUID()
  public targetId!: string;

  @IsEnum(ReportReason)
  public reason!: ReportReason;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  public description?: string;
}
