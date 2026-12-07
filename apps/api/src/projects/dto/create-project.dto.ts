import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";
import { ProjectBudgetType, ProjectExperienceLevel } from "@skillbridge/prisma";

export class CreateProjectDto {
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(160) public title!: string;
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(8000) public description!: string;
  @ApiPropertyOptional({ format: "uuid" }) @IsOptional() @IsUUID() public categoryId?: string;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(60, { each: true }) public requiredSkills!: string[];
  @ApiProperty({ enum: ProjectBudgetType }) @IsEnum(ProjectBudgetType) public budgetType!: ProjectBudgetType;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public budgetMinCents!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public budgetMaxCents!: number;
  @ApiPropertyOptional({ default: "BDT" }) @IsOptional() @IsString() @MinLength(3) @MaxLength(3) public currency?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650) public estimatedDurationDays?: number;
  @ApiPropertyOptional({ enum: ProjectExperienceLevel }) @IsOptional() @IsEnum(ProjectExperienceLevel) public experienceLevel?: ProjectExperienceLevel;
  @ApiPropertyOptional() @IsOptional() @IsDateString() public proposalDeadline?: string;
}
