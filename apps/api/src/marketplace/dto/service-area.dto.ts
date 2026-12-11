import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class ServiceAreaInputDto {
  @ApiPropertyOptional({ example: "Dhaka" })
  @IsOptional() @IsString() @MaxLength(120)
  public city?: string;

  @ApiPropertyOptional({ example: "Mirpur" })
  @IsOptional() @IsString() @MaxLength(120)
  public district?: string;

  @ApiPropertyOptional({ example: "Dhaka Division" })
  @IsOptional() @IsString() @MaxLength(120)
  public division?: string;

  @ApiPropertyOptional({ example: "Bangladesh" })
  @IsOptional() @IsString() @MaxLength(120)
  public country?: string;

  @ApiPropertyOptional({ example: "Dhaka metro area" })
  @IsOptional() @IsString() @MaxLength(200)
  public label?: string;

  @ApiPropertyOptional({ example: 23.8103 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90)
  public latitude?: number;

  @ApiPropertyOptional({ example: 90.4125 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180)
  public longitude?: number;

  @ApiPropertyOptional({ example: 25, description: "Coverage radius in km around latitude/longitude (default 25 when matching)." })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.1) @Max(500)
  public radiusKm?: number;
}
