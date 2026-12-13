import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// Runtime import required: NestJS uses emitDecoratorMetadata for constructor DI.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Public } from "../auth/decorators/public.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateServiceDto } from "./dto/create-service.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListServicesQueryDto } from "./dto/list-services-query.dto";
 
import { PaginatedServicesResponseDto, ServiceResponseDto } from "./dto/service-response.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateServiceDto } from "./dto/update-service.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "./marketplace.service";
import { toServiceResponseDto } from "./marketplace.mapper";

@ApiTags("services")
@Controller("services")
export class ServicesController {
  public constructor(
    private readonly marketplaceService: MarketplaceService,
    private readonly authService: AuthService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "List approved public services" })
  @ApiOkResponse({ type: PaginatedServicesResponseDto })
  public async list(@Query() query: ListServicesQueryDto): Promise<PaginatedServicesResponseDto> {
    const result = await this.marketplaceService.listPublicServices(query);
    return { items: result.items.map((s) => toServiceResponseDto(s)), meta: result.meta };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @Get("my")
  @ApiBearerAuth()
  @ApiOperation({ summary: "List the authenticated freelancer's services" })
  @ApiOkResponse({ type: PaginatedServicesResponseDto })
  public async listMine(@CurrentUser() user: AuthenticatedUser, @Query() query: ListServicesQueryDto): Promise<PaginatedServicesResponseDto> {
    const result = await this.marketplaceService.listMyServices(user.id, query);
    return { items: result.items.map((s) => toServiceResponseDto(s)), meta: result.meta };
  }

  @Public()
  @Get(":slug")
  @ApiOperation({ summary: "Get a public service by slug" })
  @ApiOkResponse({ type: ServiceResponseDto })
  public async getBySlug(@Param("slug") slug: string): Promise<ServiceResponseDto> {
    const service = await this.marketplaceService.getPublicServiceBySlug(slug);
    return toServiceResponseDto(service);
  }

  @Public()
  @Get(":slug/related")
  @ApiOperation({ summary: "Related public services (same category, deterministic ranking)" })
  public async getRelated(@Param("slug") slug: string, @Query("limit") limit?: string): Promise<{ items: ServiceResponseDto[] }> {
    const items = await this.marketplaceService.listRelatedServices(slug, limit ? Number(limit) : 6);
    return { items: items.map((s) => toServiceResponseDto(s)) };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a service (freelancer only)" })
  @ApiCreatedResponse({ type: ServiceResponseDto })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateServiceDto): Promise<ServiceResponseDto> {
    const owner = await this.authService.getAuthenticatedUser(user.id);
    const service = await this.marketplaceService.createService(owner, dto);
    return toServiceResponseDto(service);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @Patch(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update own service (freelancer only)" })
  @ApiOkResponse({ type: ServiceResponseDto })
  public async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceDto,
  ): Promise<ServiceResponseDto> {
    const owner = await this.authService.getAuthenticatedUser(user.id);
    const service = await this.marketplaceService.updateService(owner, id, dto);
    return toServiceResponseDto(service);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete own service (freelancer only)" })
  public async remove(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string): Promise<void> {
    const owner = await this.authService.getAuthenticatedUser(user.id);
    await this.marketplaceService.deleteService(owner, id);
  }

}
