import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { ReportStatus } from "@skillbridge/prisma";

export class ResolveReportDto {
  @IsEnum(ReportStatus)
  public status!: ReportStatus; // RESOLVED or DISMISSED or UNDER_REVIEW

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  public resolutionNote?: string;
}
