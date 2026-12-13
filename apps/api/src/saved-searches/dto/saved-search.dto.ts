import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { DeliveryMode, ServiceType } from "@skillbridge/prisma";

export class SavedSearchFiltersDto {
  @ApiPropertyOptional({ example: "website" })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public q?: string;

  @ApiPropertyOptional({ example: "web-development" })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  public category?: string;

  @ApiPropertyOptional({ enum: ServiceType })
  @IsOptional() @IsEnum(ServiceType)
  public type?: ServiceType;

  @ApiPropertyOptional({ enum: DeliveryMode })
  @IsOptional() @IsEnum(DeliveryMode)
  public deliveryMode?: DeliveryMode;

  @ApiPropertyOptional({ example: "Dhaka" })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public city?: string;

  @ApiPropertyOptional({ example: "Mirpur" })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public district?: string;

  @ApiPropertyOptional({ example: 100000, description: "Minor units (priceCents)" })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000000)
  public minPrice?: number;

  @ApiPropertyOptional({ example: 500000, description: "Minor units (priceCents)" })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000000)
  public maxPrice?: number;

  @ApiPropertyOptional({ example: 23.8103 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90)
  public lat?: number;

  @ApiPropertyOptional({ example: 90.4125 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180)
  public lng?: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(100)
  public radiusKm?: number;
}

export class CreateSavedSearchDto {
  @ApiPropertyOptional({ example: "Dhaka web designers", maxLength: 120 })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public name?: string;

  @ApiPropertyOptional({ type: SavedSearchFiltersDto })
  @ValidateNested()
  @Type(() => SavedSearchFiltersDto)
  public filters!: SavedSearchFiltersDto;

  @ApiPropertyOptional({ example: false })
  @IsOptional() @IsBoolean()
  public alertEnabled?: boolean;
}

export class UpdateSavedSearchDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional() @IsString() @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public name?: string;

  @ApiPropertyOptional({ type: SavedSearchFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SavedSearchFiltersDto)
  public filters?: SavedSearchFiltersDto;

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  public alertEnabled?: boolean;
}
