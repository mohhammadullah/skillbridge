import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export class CreateAiConversationDto {
  @ApiPropertyOptional({ description: "Optional initial title (defaults to first message later)" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(trim)
  public title?: string;
}

export class RenameAiConversationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Transform(trim)
  public title!: string;
}

export class SendAiChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  @Transform(trim)
  public content!: string;
}
