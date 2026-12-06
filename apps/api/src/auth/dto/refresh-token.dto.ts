import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";

export class RefreshTokenDto {
  @ApiProperty({ description: "A previously issued refresh token." })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  public refreshToken!: string;
}
