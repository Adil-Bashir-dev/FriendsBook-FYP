import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { CallService } from './call.service';
import { ChatService } from './chat.service';

/**
 * Chat realtime handlers on the shared Socket.io server (D16=A user rooms).
 * Connection/auth remains on NotificationsGateway.
 */
@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly callService: CallService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  handleDisconnect(client: Socket) {
    const userId = this.userId(client);
    if (!userId) return;
    this.chatService.clearActiveConversationForSocket(userId, client.id);
    this.callService.scheduleDisconnect(userId);
  }

  private userId(client: Socket): string | null {
    const id = client.data?.userId as string | undefined;
    return id || null;
  }

  @SubscribeMessage('chat:send')
  async onSend(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    body: {
      conversationId?: string;
      recipientId?: string;
      content?: string;
      imageUrl?: string;
      videoUrl?: string;
      audioUrl?: string;
      clientMessageId?: string;
    },
  ) {
    const senderId = this.userId(client);
    if (!senderId) {
      return { ok: false, error: 'Unauthorized' };
    }
    try {
      const result = await this.chatService.sendMessage({
        senderId,
        conversationId: body?.conversationId,
        recipientId: body?.recipientId,
        content: body?.content,
        imageUrl: body?.imageUrl,
        videoUrl: body?.videoUrl,
        audioUrl: body?.audioUrl,
        clientMessageId: body?.clientMessageId,
      });
      return { ok: true, ...result };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to send message';
      this.logger.debug(`chat:send failed: ${message}`);
      return { ok: false, error: message };
    }
  }

  @SubscribeMessage('chat:edit')
  async onEdit(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { messageId?: string; content?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.messageId) {
      return { ok: false, error: 'Invalid payload' };
    }
    try {
      const result = await this.chatService.editMessage(
        userId,
        body.messageId,
        body.content,
      );
      return { ok: true, ...result };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to edit message';
      return { ok: false, error: message };
    }
  }

  @SubscribeMessage('chat:delete')
  async onDelete(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { messageId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.messageId) {
      return { ok: false, error: 'Invalid payload' };
    }
    try {
      const result = await this.chatService.deleteMessage(userId, body.messageId);
      return { ok: true, ...result };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to delete message';
      return { ok: false, error: message };
    }
  }

  @SubscribeMessage('chat:typing')
  async onTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    body: { conversationId?: string; isTyping?: boolean },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.conversationId) {
      return { ok: false };
    }
    try {
      const otherId = await this.chatService.getOtherParticipantId(
        userId,
        body.conversationId,
      );
      this.notificationsGateway.emitToUsers([otherId], 'chat:typing', {
        conversationId: body.conversationId,
        userId,
        isTyping: !!body.isTyping,
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  @SubscribeMessage('chat:ack-seen')
  async onAckSeen(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    body: { conversationId?: string; upToMessageId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.conversationId) {
      return { ok: false, error: 'Invalid payload' };
    }
    try {
      const result = await this.chatService.acknowledgeSeen(
        userId,
        body.conversationId,
        body.upToMessageId,
      );
      return { ok: true, ...result };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to ack seen';
      return { ok: false, error: message };
    }
  }

  @SubscribeMessage('chat:active')
  onActive(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId?: string | null },
  ) {
    const userId = this.userId(client);
    if (!userId) return { ok: false };
    this.chatService.setActiveConversation(
      userId,
      body?.conversationId || null,
      client.id,
    );
    return { ok: true };
  }

  @SubscribeMessage('call:invite')
  async onCallInvite(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId?: string; recipientId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId) return { ok: false, error: 'Unauthorized' };
    return this.callService.invite(
      userId,
      body?.conversationId || '',
      body?.recipientId || '',
    );
  }

  @SubscribeMessage('call:accept')
  onCallAccept(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false, error: 'Invalid call.' };
    return this.callService.accept(userId, body.callId);
  }

  @SubscribeMessage('call:decline')
  decline(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false, error: 'Invalid call.' };
    return this.callService.decline(userId, body.callId);
  }

  @SubscribeMessage('call:cancel')
  cancelCall(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false, error: 'Invalid call.' };
    return this.callService.cancel(userId, body.callId);
  }

  @SubscribeMessage('call:abandon')
  abandonCall(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false };
    return this.callService.abandon(userId, body.callId);
  }

  @SubscribeMessage('call:end')
  endCall(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false, error: 'Invalid call.' };
    return this.callService.end(userId, body.callId);
  }

  @SubscribeMessage('call:signal')
  onCallSignal(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string; data?: unknown },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false };
    return this.callService.signal(userId, body.callId, body.data);
  }

  @SubscribeMessage('call:mute')
  onCallMute(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { callId?: string; muted?: boolean },
  ) {
    const userId = this.userId(client);
    if (!userId || !body?.callId) return { ok: false };
    return this.callService.mute(userId, body.callId, !!body.muted);
  }

  @SubscribeMessage('chat:reconnect-sync')
  async onReconnectSync(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { since?: string },
  ) {
    const userId = this.userId(client);
    if (!userId) return { ok: false, error: 'Unauthorized' };
    try {
      const data = await this.chatService.syncSince(userId, body?.since);
      return { ok: true, ...data };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Sync failed';
      return { ok: false, error: message };
    }
  }
}
