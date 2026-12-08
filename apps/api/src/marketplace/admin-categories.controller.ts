import { Body, Controller, Delete, Param, ParseUUIDPipe, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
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
  public constructor(private readonly marketplaceService: MarketplaceService) {}

  @Post()
  @ApiOperation({ summary: "Create a service category (admin only)" })
  @ApiOkResponse({ type: ServiceCategoryResponseDto })
  public async create(@Body() dto: CreateCategoryDto): Promise<ServiceCategoryResponseDto> {
    const category = await this.marketplaceService.createCategory(dto);
    return { id: category.id, name: category.name, slug: category.slug, description: category.description };
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete an empty service category (admin only)" })
  public async delete(@Param("id", new ParseUUIDPipe()) id: string): Promise<{ id: string; deleted: true }> {
    return this.marketplaceService.deleteCategorySafely(id);
  }
}
