import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength } from "class-validator";

export class OrderActionDto {
  @ApiPropertyOptional({ example: "Please review the latest delivery." })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public message?: string;
}
