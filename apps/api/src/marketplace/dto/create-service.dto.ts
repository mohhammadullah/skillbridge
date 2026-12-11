import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { DeliveryMode, ServiceType } from "@skillbridge/prisma";
import { ServiceImageInputDto } from "./service-image.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ServiceAreaInputDto } from "./service-area.dto";

export class CreateServiceDto {
  @ApiProperty({ example: "Professional WordPress website for small businesses" })
  @IsString()
  @MinLength(5)
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public title!: string;

  @ApiProperty({ example: "I will design and build a fast, responsive business website..." })
  @IsString()
  @MinLength(30)
  @MaxLength(5000)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public description!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  public categoryId!: string;

  @ApiProperty({ enum: ServiceType, example: ServiceType.DIGITAL })
  @IsEnum(ServiceType)
  public type!: ServiceType;

  @ApiProperty({ enum: DeliveryMode, example: DeliveryMode.REMOTE })
  @IsEnum(DeliveryMode)
  public deliveryMode!: DeliveryMode;

  @ApiProperty({ example: 500000, description: "Starting price in minor units (BDT paisa/cents)." })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000000)
  public priceCents!: number;

  @ApiPropertyOptional({ example: "BDT", default: "BDT" })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(3)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toUpperCase() : value))
  public currency?: string;

  @ApiProperty({ example: 7, description: "Estimated delivery time in days." })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  public deliveryTimeDays!: number;

  @ApiPropertyOptional({ example: "Dhaka" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public locationCity?: string;

  @ApiPropertyOptional({ example: "Bangladesh" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public locationCountry?: string;

  @ApiPropertyOptional({ example: "Available for on-site visits within Dhaka." })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public locationNotes?: string;

  @ApiPropertyOptional({ type: [ServiceImageInputDto], description: "Image URLs (no upload storage configured in this phase)." })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ServiceImageInputDto)
  public images?: ServiceImageInputDto[];

  @ApiPropertyOptional({ type: [ServiceAreaInputDto], description: "Structured coverage areas for on-site/physical services. Replaces legacy location text when matching bookings." })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ServiceAreaInputDto)
  public areas?: ServiceAreaInputDto[];
}
