import { Controller, Get, NotFoundException, Param } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "./marketplace.service";
import { ServiceCategoryResponseDto } from "./dto/service-response.dto";

@ApiTags("categories")
@Controller("categories")
export class CategoriesController {
  public constructor(private readonly marketplaceService: MarketplaceService) {}

  @Get()
  @ApiOperation({ summary: "List service categories" })
  @ApiOkResponse({ type: [ServiceCategoryResponseDto] })
  public async list(): Promise<ServiceCategoryResponseDto[]> {
    const categories = await this.marketplaceService.listCategories();
    return categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, _count: c._count }));
  }

  @Get(":slug")
  @ApiOperation({ summary: "Get a category by slug" })
  @ApiOkResponse({ type: ServiceCategoryResponseDto })
  public async getBySlug(@Param("slug") slug: string): Promise<ServiceCategoryResponseDto> {
    const categories = await this.marketplaceService.listCategories();
    const category = categories.find((c) => c.slug === slug);
    if (!category) {
      throw new NotFoundException("Category not found");
    }
    return { id: category.id, name: category.name, slug: category.slug, description: category.description, _count: category._count };
  }
}
