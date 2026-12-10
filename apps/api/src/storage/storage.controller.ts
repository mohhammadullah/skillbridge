import { BadRequestException, Catch, Controller, type ExceptionFilter, Post, UploadedFile, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import { memoryStorage, MulterError } from "multer";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { MAX_IMAGE_BYTES } from "./image-sniff";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { StorageService } from "./storage.service";

type UploadedImageFile = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
};

@Catch(MulterError)
export class MulterUploadExceptionFilter implements ExceptionFilter {
  public catch(exception: MulterError) {
    if (exception.code === "LIMIT_FILE_SIZE") {
      throw new BadRequestException(`Image exceeds the ${MAX_IMAGE_BYTES / (1024 * 1024)} MB limit`);
    }
    if (exception.code === "LIMIT_UNEXPECTED_FILE") {
      throw new BadRequestException("Unexpected file field; send the image as form field 'file'");
    }
    throw new BadRequestException("Invalid file upload");
  }
}

@ApiTags("uploads")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseFilters(MulterUploadExceptionFilter)
@Controller("uploads")
export class StorageController {
  public constructor(private readonly storage: StorageService) {}

  @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  @Post("images")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES } }))
  public async uploadImage(@UploadedFile() file?: UploadedImageFile) {
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException("A file is required");
    return this.storage.saveImage(file.buffer);
  }
}
