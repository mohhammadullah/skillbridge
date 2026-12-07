import { Type } from "class-transformer";
import { IsArray, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min, MinLength, ArrayMaxSize } from "class-validator";
export class CreateProductDto {
  @IsString() @MinLength(3) @MaxLength(160) public title!: string;
  @IsString() @MinLength(10) @MaxLength(8000) public description!: string;
  @IsOptional() @IsString() @MaxLength(120) public category?: string;
  @IsOptional() @IsString() @MaxLength(120) public brand?: string;
  @IsOptional() @IsString() @MaxLength(80) public sku?: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public priceCents!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public compareAtPriceCents?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(3) public currency?: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1000000) public stockQuantity!: number;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUrl({ require_protocol: true, protocols: ["https"] }, { each: true }) public imageUrls?: string[];
}
export class UpdateProductDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) public title?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(8000) public description?: string;
  @IsOptional() @IsString() @MaxLength(120) public category?: string;
  @IsOptional() @IsString() @MaxLength(120) public brand?: string;
  @IsOptional() @IsString() @MaxLength(80) public sku?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public priceCents?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public compareAtPriceCents?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(3) public currency?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000000) public stockQuantity?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUrl({ require_protocol: true, protocols: ["https"] }, { each: true }) public imageUrls?: string[];
}
