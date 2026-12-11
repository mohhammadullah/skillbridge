import { Controller, Get, Param, ParseUUIDPipe } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../auth/decorators/public.decorator";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PublicProvidersService } from "./public-providers.service";

@ApiTags("providers")
@Controller()
export class PublicProvidersController {
  public constructor(private readonly providers: PublicProvidersService) {}

  @Public()
  @Get("providers/:providerId")
  public getProvider(@Param("providerId", new ParseUUIDPipe()) providerId: string) {
    return this.providers.getPublicProvider(providerId);
  }
}
