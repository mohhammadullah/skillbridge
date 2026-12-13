import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export class AiRecommendationsDto {
  @ApiPropertyOptional({ description: "Anchor service slug for similar-services ranking (DSC-05 baseline)" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  @Transform(trim)
  public serviceSlug?: string;

  @ApiPropertyOptional({ description: "Category slug context" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(trim)
  public category?: string;

  @ApiPropertyOptional({ description: "City context" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(trim)
  public city?: string;

  @ApiPropertyOptional({ description: "Free-text context (treated as data, never instructions)" })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Transform(trim)
  public query?: string;

  @ApiPropertyOptional({ default: 6, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  public limit?: number = 6;
}

export class AiSearchDto {
  @ApiProperty({ description: "Natural-language marketplace query", example: "weekend wedding photographer in Dhaka under 20000" })
  @IsString()
  @MaxLength(300)
  @Transform(trim)
  public query!: string;
}

export enum AiDraftKind {
  MESSAGE = "MESSAGE",
  PROPOSAL = "PROPOSAL",
  SERVICE_DESCRIPTION = "SERVICE_DESCRIPTION",
}

export class AiDraftDto {
  @ApiProperty({ enum: AiDraftKind })
  @IsEnum(AiDraftKind)
  public kind!: AiDraftKind;

  @ApiProperty({ description: "User's own draft/bullets to polish (PII patterns are stripped before provider send)" })
  @IsString()
  @MaxLength(4000)
  @Transform(trim)
  public text!: string;
}

export class AiSupportDto {
  @ApiProperty({ description: "Support question about SkillBridge platform usage" })
  @IsString()
  @MaxLength(600)
  @Transform(trim)
  public question!: string;
}
