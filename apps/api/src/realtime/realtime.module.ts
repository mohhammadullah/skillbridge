import { Module, forwardRef } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChatModule } from "../chat/chat.module";
import { ChatGateway } from "./chat.gateway";
import { RealtimeController } from "./realtime.controller";
import { SocketTicketService } from "./socket-ticket.service";

@Module({
  imports: [AuthModule, forwardRef(() => ChatModule)],
  controllers: [RealtimeController],
  providers: [SocketTicketService, ChatGateway],
  exports: [SocketTicketService, ChatGateway],
})
export class RealtimeModule {}
