import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AiService } from "./ai.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AiDraftDto, AiRecommendationsDto, AiSearchDto, AiSupportDto } from "./dto/ai.dto";

/**
 * AI-01..05 backend-only endpoints (Phase 8). Every handler re-resolves the
 * authenticated user through AuthService (suspension gate) and delegates to
 * AiService; when AI_ENABLED=false the drafting/support routes return 503
 * and recommendations/search use their deterministic baselines.
 */
@ApiTags("ai")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("ai")
export class AiController {
  public constructor(
    private readonly ai: AiService,
    private readonly authService: AuthService,
  ) {}

  @Get("status")
  @ApiOperation({ summary: "AI feature status (enabled/configured only — never secrets)" })
  public async status(@CurrentUser() user: AuthenticatedUser) {
    await this.authService.getAuthenticatedUser(user.id);
    return this.ai.status();
  }

  @Post("recommendations")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Grounded service recommendations (AI re-ranks DSC-05 candidates; deterministic fallback)" })
  public async recommendations(@CurrentUser() user: AuthenticatedUser, @Body() dto: AiRecommendationsDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ai.recommendations(u, dto);
  }

  @Post("search")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Natural-language search mapped to validated marketplace filters" })
  public async search(@CurrentUser() user: AuthenticatedUser, @Body() dto: AiSearchDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ai.search(u, dto);
  }

  @Post("draft")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Drafting assistant — returns text for the user to review; never sends or persists it" })
  public async draft(@CurrentUser() user: AuthenticatedUser, @Body() dto: AiDraftDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ai.draft(u, dto);
  }

  @Post("support")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Support assistant grounded in curated help entries + caller's own summaries" })
  public async support(@CurrentUser() user: AuthenticatedUser, @Body() dto: AiSupportDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ai.support(u, dto);
  }

  @Get("admin/usage")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: AI usage ledger summary (metadata only)" })
  public async adminUsage(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ai.adminUsage(u);
  }
}
