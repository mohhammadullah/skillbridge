import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ReviewStatus, UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateReviewDto } from "./dto/create-review.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ModerateReviewDto } from "./dto/moderate-review.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ReviewsService } from "./reviews.service";

@ApiTags("reviews")
@Controller("reviews")
export class ReviewsController {
  public constructor(
    private readonly reviewsService: ReviewsService,
    private readonly authService: AuthService,
  ) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post()
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Submit a review for a completed order (customer)" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateReviewDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reviewsService.create(u, dto);
  }

  @Get("provider/:providerId")
  @ApiOperation({ summary: "List published reviews for a provider" })
  public async listForProvider(
    @Param("providerId", new ParseUUIDPipe()) providerId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.reviewsService.listForProvider(providerId, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @Get("product/:productId")
  @ApiOperation({ summary: "List published reviews for product orders containing this product" })
  public async listForProduct(
    @Param("productId", new ParseUUIDPipe()) productId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.reviewsService.listForProduct(productId, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("me")
  @ApiOperation({ summary: "List my submitted reviews" })
  public async listMine(@CurrentUser() user: AuthenticatedUser, @Query("page") page?: string, @Query("limit") limit?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reviewsService.listMine(u, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: list reviews for moderation" })
  public async adminList(@CurrentUser() user: AuthenticatedUser, @Query("page") page?: string, @Query("limit") limit?: string, @Query("status") status?: ReviewStatus) {
    await this.authService.getAuthenticatedUser(user.id);
    const safeStatus = status && Object.values(ReviewStatus).includes(status) ? status : undefined;
    return this.reviewsService.adminList(page ? Number(page) : 1, limit ? Number(limit) : 20, safeStatus);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a published review by id" })
  public async getById(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.reviewsService.getById(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch(":id/moderate")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: moderate review visibility" })
  public async moderate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: ModerateReviewDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reviewsService.moderate(u, id, dto.status);
  }
}

