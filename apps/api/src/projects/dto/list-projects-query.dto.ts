import { Type } from "class-transformer";
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from "class-validator";
import { ProjectBudgetType, ProjectExperienceLevel, ProjectStatus } from "@skillbridge/prisma";

export class ListProjectsQueryDto {
  @IsOptional() @IsString() public q?: string;
  @IsOptional() @IsString() public categoryId?: string;
  @IsOptional() @IsString() public skill?: string;
  @IsOptional() @IsEnum(ProjectBudgetType) public budgetType?: ProjectBudgetType;
  @IsOptional() @IsEnum(ProjectExperienceLevel) public experienceLevel?: ProjectExperienceLevel;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) public minBudgetCents?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) public maxBudgetCents?: number;
  @IsOptional() @IsEnum(ProjectStatus) public status?: ProjectStatus; // admin/owner use
  @IsOptional() @IsString() public sort?: "newest" | "budget_asc" | "budget_desc";
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) public page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) public limit?: number;
}
