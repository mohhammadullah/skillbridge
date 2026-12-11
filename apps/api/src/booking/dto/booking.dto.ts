import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from "class-validator";
import { BookingStatus } from "@skillbridge/prisma";

export class CreateBookingDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  public serviceId!: string;

  @ApiProperty({ example: "2026-12-20" })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  public date!: string;

  @ApiProperty({ example: "10:00" })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  public startTime!: string;

  @ApiPropertyOptional({ example: "Asia/Dhaka" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public timezone?: string;

  @ApiPropertyOptional({ example: "I need help with...", maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public customerNotes?: string;

  @ApiPropertyOptional({ example: "Dhaka", description: "Customer city (required for on-site services with coverage areas)" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public customerCity?: string;

  @ApiPropertyOptional({ example: "Mirpur" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public customerDistrict?: string;

  @ApiPropertyOptional({ example: 23.8103, description: "Customer latitude for radius matching (matched only, not stored)" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  public customerLatitude?: number;

  @ApiPropertyOptional({ example: 90.4125 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  public customerLongitude?: number;
}

export class ListBookingsQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  public status?: BookingStatus;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  public page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  public limit?: number = 20;
}

export class ListSlotsQueryDto {
  @ApiProperty({ example: "2026-12-20" })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  public date!: string;

  @ApiPropertyOptional({ example: "Asia/Dhaka" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  public timezone?: string;
}
