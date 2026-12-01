import { IsOptional, IsUUID } from 'class-validator';

export class StartRunDto {
  /** The message to analyse. Default: the lead's latest inbound message. */
  @IsOptional()
  @IsUUID()
  messageId?: string;
}
