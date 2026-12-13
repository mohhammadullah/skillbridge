import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { normalizeClientIp } from "./auth-rate-limit";

/**
 * Client IP for auth throttling. Deployed topology is client → Cloudflare →
 * Render LB → app: the LAST X-Forwarded-For entry is a rotating edge-egress
 * IP (useless as a key, proven on staging), and the FIRST entry is
 * client-spoofable. Cloudflare overwrites CF-Connecting-IP with the real
 * client IP and clients cannot forge it through Cloudflare, so it wins;
 * fall back to X-Real-IP, then the last XFF entry, then socket IP.
 */
function clientIp(req: Request): string {
  const header = (name: string) => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v)?.trim();
  };
  const cfIp = header("cf-connecting-ip");
  if (cfIp) return normalizeClientIp(cfIp);
  const realIp = header("x-real-ip");
  if (realIp) return normalizeClientIp(realIp);
  const forwarded = req.headers["x-forwarded-for"];
  const entries = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const picked = entries[entries.length - 1] || req.ip || "unknown";
  return normalizeClientIp(picked);
}
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { AuthenticatedUser } from "./auth.interfaces";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "./auth.service";
import { CurrentUser } from "./decorators/current-user.decorator";
import { Public } from "./decorators/public.decorator";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
 
import { AuthResponseDto, AuthTokensResponseDto } from "./dto/auth-tokens-response.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { LoginDto } from "./dto/login.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { RefreshTokenDto } from "./dto/refresh-token.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { RegisterDto } from "./dto/register.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateProfileDto } from "./dto/update-profile.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
 
import { UserResponseDto } from "./dto/user-response.dto";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
 
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  public constructor(private readonly authService: AuthService) {}

  @Public()
  @Post("register")
  @ApiOperation({ summary: "Register a new CUSTOMER or FREELANCER account" })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiBadRequestResponse({ description: "Invalid request body" })
  @ApiConflictResponse({ description: "An account with this email already exists" })
  public async register(@Body() dto: RegisterDto, @Req() req: Request): Promise<AuthResponseDto> {
    const result = await this.authService.register(dto, clientIp(req));
    return {
      user: this.authService.toUserResponse(result.user),
      tokens: result.tokens,
    };
  }

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Authenticate with email and password" })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiBadRequestResponse({ description: "Invalid request body" })
  @ApiUnauthorizedResponse({ description: "Invalid email or password" })
  public async login(@Body() dto: LoginDto, @Req() req: Request): Promise<AuthResponseDto> {
    const result = await this.authService.login(dto, clientIp(req));
    return {
      user: this.authService.toUserResponse(result.user),
      tokens: result.tokens,
    };
  }

  @Public()
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Rotate a refresh token and issue a new token pair" })
  @ApiOkResponse({ type: AuthTokensResponseDto })
  @ApiBadRequestResponse({ description: "Invalid request body" })
  @ApiUnauthorizedResponse({ description: "Refresh token is invalid, expired, or revoked" })
  public async refresh(@Body() dto: RefreshTokenDto): Promise<AuthTokensResponseDto> {
    const result = await this.authService.refresh(dto.refreshToken);
    return result.tokens;
  }

  @Public()
  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Revoke a refresh token" })
  @ApiBadRequestResponse({ description: "Invalid request body" })
  @ApiUnauthorizedResponse({ description: "Refresh token is invalid or expired" })
  public async logout(@Body() dto: RefreshTokenDto): Promise<void> {
    await this.authService.logout(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get the currently authenticated user" })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  public async me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponseDto> {
    const freshUser = await this.authService.getAuthenticatedUser(user.id);
    return this.authService.toUserResponse(freshUser);
  }

  @UseGuards(JwtAuthGuard)
  @Patch("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update the currently authenticated user's profile name" })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: "Missing or invalid access token" })
  public async updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto): Promise<UserResponseDto> {
    const updated = await this.authService.updateProfileName(user.id, dto.name);
    return this.authService.toUserResponse(updated);
  }
}
