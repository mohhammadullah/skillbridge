import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";

export class WeeklyRuleDto {
  @ApiProperty({ example: 1, description: "0=Sunday ... 6=Saturday" })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  public dayOfWeek!: number;

  @ApiProperty({ example: "09:00" })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  public startTime!: string;

  @ApiProperty({ example: "17:00" })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  public endTime!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  public isEnabled?: boolean = true;
}

export class UpsertAvailabilityDto {
  @ApiPropertyOptional({ example: "Asia/Dhaka" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public timezone?: string;

  @ApiProperty({ example: 60 })
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(480)
  public slotDurationMinutes!: number;

  @ApiPropertyOptional({ example: 15, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  public bufferMinutes?: number = 0;

  @ApiProperty({ type: [WeeklyRuleDto] })
  @IsArray()
  @ArrayMaxSize(14)
  @ValidateNested({ each: true })
  @Type(() => WeeklyRuleDto)
  public weeklyRules!: WeeklyRuleDto[];
}

export class CreateAvailabilityExceptionDto {
  @ApiProperty({ example: "2026-12-20", description: "Date in YYYY-MM-DD" })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  public date!: string;

  @ApiPropertyOptional({ default: false, description: "false = unavailable, true = custom available window" })
  @IsOptional()
  @IsBoolean()
  public isAvailable?: boolean = false;

  @ApiPropertyOptional({ example: "10:00" })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  public startTime?: string;

  @ApiPropertyOptional({ example: "14:00" })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  public endTime?: string;

  @ApiPropertyOptional({ example: "Public holiday" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  public reason?: string;
}
