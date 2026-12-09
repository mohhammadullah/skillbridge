import { Body, Controller, Delete, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateCategoryDto } from "./dto/create-category.dto";
import { ServiceCategoryResponseDto } from "./dto/service-response.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "./marketplace.service";

@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/categories")
export class AdminCategoriesController {
  public constructor(
    private readonly marketplaceService: MarketplaceService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Create a service category (admin only)" })
  @ApiOkResponse({ type: ServiceCategoryResponseDto })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCategoryDto): Promise<ServiceCategoryResponseDto> {
    const actor = await this.authService.getAuthenticatedUser(user.id);
    const category = await this.marketplaceService.createCategory(actor, dto);
    return { id: category.id, name: category.name, slug: category.slug, description: category.description };
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete an empty service category (admin only)" })
  public async delete(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string): Promise<{ id: string; deleted: true }> {
    const actor = await this.authService.getAuthenticatedUser(user.id);
    return this.marketplaceService.deleteCategorySafely(actor, id);
  }
}
