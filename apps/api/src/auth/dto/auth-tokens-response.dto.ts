import { ApiProperty } from "@nestjs/swagger";
import { UserResponseDto } from "./user-response.dto";

export class AuthTokensResponseDto {
  @ApiProperty({ description: "JWT access token for Authorization: Bearer <token>" })
  public accessToken!: string;

  @ApiProperty({ description: "Opaque-looking JWT refresh token; store securely client-side." })
  public refreshToken!: string;

  @ApiProperty({ example: "Bearer" })
  public tokenType!: "Bearer";

  @ApiProperty({ example: 900, description: "Access token lifetime in seconds." })
  public accessTokenExpiresInSeconds!: number;
}

export class AuthResponseDto {
  @ApiProperty({ type: () => AuthTokensResponseDto })
  public tokens!: AuthTokensResponseDto;

  @ApiProperty({ type: () => UserResponseDto, description: "The authenticated user profile (no secrets)." })
  public user!: UserResponseDto;
}
