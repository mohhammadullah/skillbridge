import { IsString, MaxLength, MinLength } from "class-validator";

export class DisputeMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  public message!: string;
}
