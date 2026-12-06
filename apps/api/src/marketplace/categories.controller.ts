import { Body, Controller, Get, NotFoundException, Param, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { Transform } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "./marketplace.service";
import { ServiceCategoryResponseDto } from "./dto/service-response.dto";

class CreateCategoryDto {
  @ApiProperty({ example: "Web Development" })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  public name!: string;

  @ApiPropertyOptional({ example: "web-development" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  public slug?: string;

  @ApiPropertyOptional({ example: "Websites, web apps, and related services." })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  public description?: string;
}

@ApiTags("categories")
@Controller("categories")
export class CategoriesController {
  public constructor(private readonly marketplaceService: MarketplaceService) {}

  @Get()
  @ApiOperation({ summary: "List service categories" })
  @ApiOkResponse({ type: [ServiceCategoryResponseDto] })
  public async list(): Promise<ServiceCategoryResponseDto[]> {
    const categories = await this.marketplaceService.listCategories();
    return categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description }));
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
    return { id: category.id, name: category.name, slug: category.slug, description: category.description };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a category (admin only)" })
  @ApiOkResponse({ type: ServiceCategoryResponseDto })
  public async create(@Body() dto: CreateCategoryDto): Promise<ServiceCategoryResponseDto> {
    const category = await this.marketplaceService.createCategory(dto);
    return { id: category.id, name: category.name, slug: category.slug, description: category.description };
  }
}
