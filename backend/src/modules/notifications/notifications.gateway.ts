import { Inject, Logger, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { FriendsService } from '../friends/friends.service';
import { User, UserDocument } from '../users/schemas/user.schema';

type JwtPayload = {
  sub: string;
  email?: string;
  role?: string;
};

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(NotificationsGateway.name);

  /** userId -> set of connected socket ids */
  private readonly socketsByUser = new Map<string, Set<string>>();

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(forwardRef(() => FriendsService))
    private readonly friendsService: FriendsService,
    @InjectModel(User.name)
    private readonly userModel?: Model<UserDocument>,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const secret = this.configService.get<string>('jwt.accessSecret');
      if (!secret) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret,
      });
      const userId = payload.sub;
      if (!userId) {
        client.disconnect(true);
        return;
      }

      // Suspended or deactivated accounts cannot open a realtime session.
      if (this.userModel) {
        const account = await this.userModel
          .findById(userId)
          .select('isActive suspendedAt suspensionReason onboardingCompleted')
          .lean();
        if (account?.suspendedAt) {
          // A session that was open (or refreshed) during a suspension is told why, then closed.
          const reason = account.suspensionReason || '';
          const prefix = 'Community Guidelines violation: ';
          client.emit('account:suspended', {
            message:
              'Your account has been temporarily suspended for violating the FriendsBook Community Guidelines. Check your email for details.',
            categoryLabel: reason.startsWith(prefix)
              ? reason.slice(prefix.length)
              : '',
            accountSuspended: true,
          });
          setTimeout(() => client.disconnect(true), 500);
          return;
        }
        // Like the REST guard, realtime features open only after the interests are chosen.
        if (
          !account ||
          account.isActive === false ||
          !account.onboardingCompleted
        ) {
          client.disconnect(true);
          return;
        }
      }

      client.data.userId = userId;
      const existing = this.socketsByUser.get(userId) ?? new Set<string>();
      const wasOffline = existing.size === 0;
      existing.add(client.id);
      this.socketsByUser.set(userId, existing);
      await client.join(this.userRoom(userId));

      const friendIds = await this.friendsService.getFriendIds(userId);
      if (wasOffline) {
        this.emitToUsers(friendIds, 'presence:update', {
          userId,
          status: 'online',
        });
      }
      const onlineUserIds = friendIds.filter((id) => this.isUserOnline(id));
      client.emit('presence:snapshot', { onlineUserIds });
    } catch {
      this.logger.debug(`Socket auth failed for ${client.id}`);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket) {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return;
    const set = this.socketsByUser.get(userId);
    if (!set) return;
    set.delete(client.id);
    if (set.size === 0) {
      this.socketsByUser.delete(userId);
      await this.emitPresence(userId, 'offline');
    }
  }

  isUserOnline(userId: string): boolean {
    const set = this.socketsByUser.get(userId);
    return !!set && set.size > 0;
  }

  emitNotificationNew(userId: string, payload: unknown) {
    this.server.to(this.userRoom(userId)).emit('notification:new', payload);
  }

  /** M4/M6/M7 fanout — reuses the same JWT-authenticated gateway. */
  emitToUsers(userIds: string[], event: string, payload: unknown) {
    const unique = [...new Set(userIds.filter(Boolean))];
    for (const userId of unique) {
      this.server.to(this.userRoom(userId)).emit(event, payload);
    }
  }

  /** People with a live socket. Used so Marketplace stays current without a new gateway. */
  /** Tells every open session of this user why, then closes them (account suspension). */
  disconnectUser(userId: string, event: string, payload: unknown) {
    if (!this.server) return;
    const room = this.userRoom(userId);
    this.server.to(room).emit(event, payload);
    // Give the client a moment to receive the event before the sockets close.
    setTimeout(() => {
      this.server.in(room).disconnectSockets(true);
    }, 500);
  }

  emitToOnlineUsers(event: string, payload: unknown) {
    this.emitToUsers(this.onlineUserIds(), event, payload);
  }

  onlineUserIds(): string[] {
    return [...this.socketsByUser.keys()];
  }

  private async emitPresence(userId: string, status: 'online' | 'offline') {
    try {
      const friendIds = await this.friendsService.getFriendIds(userId);
      this.emitToUsers(friendIds, 'presence:update', { userId, status });
    } catch (error) {
      this.logger.debug(
        `presence emit failed for ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private userRoom(userId: string) {
    return `user:${userId}`;
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.trim();
    }

    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }

    const queryToken = client.handshake.query?.token;
    if (typeof queryToken === 'string' && queryToken.trim()) {
      return queryToken.trim();
    }

    return null;
  }
}
