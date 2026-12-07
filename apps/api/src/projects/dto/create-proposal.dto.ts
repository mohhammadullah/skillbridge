import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";

export class CreateProposalDto {
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(5000) public coverLetter!: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(0) @Max(1000000000) public proposedAmountCents!: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650) public proposedDurationDays?: number;
}
