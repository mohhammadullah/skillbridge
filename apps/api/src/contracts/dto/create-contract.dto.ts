import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";

export class CreateContractDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  public bookingId!: string;

  @ApiProperty({ example: "Website landing page delivery" })
  @IsString() @MinLength(3) @MaxLength(120)
  public title!: string;

  @ApiProperty({ example: "Contract for the accepted booking." })
  @IsString() @MinLength(10) @MaxLength(4000)
  public description!: string;

  @ApiProperty({ example: "Design and implement landing page." })
  @IsString() @MinLength(10) @MaxLength(4000)
  public scope!: string;

  @ApiProperty({ type: [String], example: ["Hero section", "Contact form"] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @IsString({ each: true }) @MinLength(2, { each: true }) @MaxLength(200, { each: true })
  public deliverables!: string[];

  @ApiProperty({ example: 150000, description: "Amount in minor units (cents/poisha)" })
  @Type(() => Number) @IsInt() @Min(0) @Max(100000000)
  public totalAmountCents!: number;

  @ApiPropertyOptional({ example: "BDT", default: "BDT" })
  @IsOptional() @IsString() @MinLength(3) @MaxLength(3)
  public currency?: string;

  @ApiProperty({ example: "2026-12-10T00:00:00.000Z" })
  @IsDateString()
  public startAt!: string;

  @ApiProperty({ example: "2026-12-20T00:00:00.000Z" })
  @IsDateString()
  public dueAt!: string;

  @ApiPropertyOptional({ example: 2, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(20)
  public revisionLimit?: number;

  @ApiProperty({ example: "Either party may cancel before work starts with written notice." })
  @IsString() @MinLength(5) @MaxLength(2000)
  public cancellationPolicy!: string;

  @ApiProperty({ example: "Both parties agree to the listed scope, deliverables, timeline, and amount." })
  @IsString() @MinLength(10) @MaxLength(8000)
  public terms!: string;
}
