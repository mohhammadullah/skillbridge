import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from "class-validator";

export class ServiceImageInputDto {
  @ApiProperty({ example: "https://images.example.com/service-cover.jpg" })
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  public url!: string;

  @ApiPropertyOptional({ example: "Website design preview" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  public altText?: string;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  public sortOrder?: number;
}
