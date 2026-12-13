import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateSavedSearchDto, UpdateSavedSearchDto } from "./dto/saved-search.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SavedSearchesService } from "./saved-searches.service";

@ApiTags("saved-searches")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("saved-searches")
export class SavedSearchesController {
  public constructor(
    private readonly savedSearches: SavedSearchesService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Save a marketplace service search (owner-private)" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSavedSearchDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.savedSearches.create(u, dto);
  }

  @Get()
  @ApiOperation({ summary: "List my saved searches" })
  public async list(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.savedSearches.listMine(u);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update my saved search (name, filters, alerts)" })
  public async update(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateSavedSearchDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.savedSearches.update(u, id, dto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete my saved search" })
  public async remove(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.savedSearches.remove(u, id);
  }
}
