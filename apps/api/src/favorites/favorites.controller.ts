import { Body, Controller, Delete, Get, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { FavoriteTargetType } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ToggleFavoriteDto } from "./dto/favorites.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { FavoritesService } from "./favorites.service";

@ApiTags("favorites")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("favorites")
export class FavoritesController {
  public constructor(
    private readonly favorites: FavoritesService,
    private readonly auth: AuthService,
  ) {}

  @Post("toggle")
  @ApiOperation({ summary: "Toggle a favorite (service/product/appointment service/provider/local business)" })
  public async toggle(@CurrentUser() user: AuthenticatedUser, @Body() dto: ToggleFavoriteDto) {
    const u = await this.auth.getAuthenticatedUser(user.id);
    return this.favorites.toggle(u, dto.targetType, dto.targetId);
  }

  @Delete()
  @ApiOperation({ summary: "Remove a favorite by type and id" })
  public async remove(@CurrentUser() user: AuthenticatedUser, @Body() dto: ToggleFavoriteDto) {
    const u = await this.auth.getAuthenticatedUser(user.id);
    return this.favorites.remove(u, dto.targetType, dto.targetId);
  }

  @Get()
  @ApiOperation({ summary: "List my favorite items (only currently-public targets)" })
  public async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("type") type?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const u = await this.auth.getAuthenticatedUser(user.id);
    const safeType = type && Object.values(FavoriteTargetType).includes(type as FavoriteTargetType) ? (type as FavoriteTargetType) : undefined;
    return this.favorites.list(u, safeType, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }
}
