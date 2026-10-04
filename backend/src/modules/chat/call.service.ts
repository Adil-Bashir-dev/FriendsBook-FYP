import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { FriendsService } from '../friends/friends.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { UsersService } from '../users/users.service';
import { ChatService } from './chat.service';

const RING_MS = 10_000;

type CallStatus = 'ringing' | 'connected' | 'ended';

type CallSession = {
  id: string;
  conversationId: string;
  callerId: string;
  calleeId: string;
  status: CallStatus;
  createdAt: number;
  connectedAt?: number;
  timer?: ReturnType<typeof setTimeout>;
  logged: boolean;
};

@Injectable()
export class CallService {
  private readonly calls = new Map<string, CallSession>();
  private readonly callByUser = new Map<string, string>();

  constructor(
    private readonly chatService: ChatService,
    private readonly friendsService: FriendsService,
    private readonly usersService: UsersService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  async invite(callerId: string, conversationId: string, recipientId: string) {
    if (!conversationId || !recipientId) {
      return { ok: false, error: 'Invalid call.' };
    }
    if (callerId === recipientId) {
      return { ok: false, error: 'You cannot call yourself.' };
    }
    if (this.callByUser.has(callerId) || this.callByUser.has(recipientId)) {
      return { ok: false, error: 'A call is already in progress.' };
    }
    try {
      await this.chatService.getOtherParticipantId(callerId, conversationId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'You cannot start this call.';
      return {
        ok: false,
        error: message.includes('connected friends')
          ? 'You can only call connected friends.'
          : message,
      };
    }
    const otherId = await this.chatService.getOtherParticipantId(
      callerId,
      conversationId,
    );
    if (otherId !== recipientId) {
      return { ok: false, error: 'You cannot start this call.' };
    }
    if (!(await this.friendsService.areFriends(callerId, recipientId))) {
      return { ok: false, error: 'You can only call connected friends.' };
    }

    const caller = await this.usersService.findById(callerId);
    const callee = await this.usersService.findById(recipientId);
    if (!caller || !callee) {
      return { ok: false, error: 'User not found.' };
    }

    const call: CallSession = {
      id: randomUUID(),
      conversationId,
      callerId,
      calleeId: recipientId,
      status: 'ringing',
      createdAt: Date.now(),
      logged: false,
    };
    this.calls.set(call.id, call);
    this.callByUser.set(callerId, call.id);
    this.callByUser.set(recipientId, call.id);
    call.timer = setTimeout(() => {
      void this.finish(call.id, callerId, 'no-answer');
    }, RING_MS);

    const callerPublic = this.usersService.toPublicUser(caller);
    const calleePublic = this.usersService.toPublicUser(callee);
    const calleeOnline = this.notificationsGateway.isUserOnline(recipientId);
    if (calleeOnline) {
      this.notificationsGateway.emitToUsers([recipientId], 'call:incoming', {
        callId: call.id,
        conversationId,
        peer: callerPublic,
      });
    }
    return {
      ok: true,
      callId: call.id,
      conversationId,
      peer: calleePublic,
      calleeOnline,
    };
  }

  accept(userId: string, callId: string) {
    const call = this.calls.get(callId);
    if (!call || call.calleeId !== userId) {
      return { ok: false, error: 'You cannot accept this call.' };
    }
    if (call.status !== 'ringing') {
      return { ok: false, error: 'This call is no longer ringing.' };
    }
    this.clearTimer(call);
    call.status = 'connected';
    call.connectedAt = Date.now();
    this.notificationsGateway.emitToUsers(
      [call.callerId, call.calleeId],
      'call:accepted',
      { callId: call.id, conversationId: call.conversationId },
    );
    return { ok: true, callId: call.id };
  }

  decline(userId: string, callId: string) {
    const call = this.calls.get(callId);
    if (!call || call.calleeId !== userId) {
      return { ok: false, error: 'You cannot decline this call.' };
    }
    return this.finish(callId, userId, 'declined');
  }

  cancel(userId: string, callId: string) {
    const call = this.calls.get(callId);
    if (!call || call.callerId !== userId) {
      return { ok: false, error: 'You cannot cancel this call.' };
    }
    if (call.status !== 'ringing') {
      return { ok: false, error: 'This call is no longer ringing.' };
    }
    return this.finish(callId, userId, 'cancelled');
  }

  end(userId: string, callId: string) {
    const call = this.calls.get(callId);
    if (!call || (call.callerId !== userId && call.calleeId !== userId)) {
      return { ok: false, error: 'You cannot end this call.' };
    }
    if (call.status === 'ringing') {
      return userId === call.callerId
        ? this.finish(callId, userId, 'cancelled')
        : this.finish(callId, userId, 'declined');
    }
    return this.finish(callId, userId, 'completed');
  }

  signal(userId: string, callId: string, data: unknown) {
    const call = this.calls.get(callId);
    if (!call || call.status === 'ended') return { ok: false };
    if (call.callerId !== userId && call.calleeId !== userId) return { ok: false };
    const otherId = call.callerId === userId ? call.calleeId : call.callerId;
    this.notificationsGateway.emitToUsers([otherId], 'call:signal', {
      callId,
      data,
    });
    return { ok: true };
  }

  mute(userId: string, callId: string, muted: boolean) {
    const call = this.calls.get(callId);
    if (!call || call.status !== 'connected') return { ok: false };
    if (call.callerId !== userId && call.calleeId !== userId) return { ok: false };
    const otherId = call.callerId === userId ? call.calleeId : call.callerId;
    this.notificationsGateway.emitToUsers([otherId], 'call:mute', {
      callId,
      userId,
      muted: !!muted,
    });
    return { ok: true };
  }

  abandon(userId: string, callId: string) {
    const call = this.calls.get(callId);
    if (!call || call.status === 'ended' || call.logged) return { ok: true };
    if (call.callerId !== userId && call.calleeId !== userId) {
      return { ok: false, error: 'You cannot end this call.' };
    }
    const outcome = call.status === 'connected' ? 'disconnected' : 'cancelled';
    return this.finish(callId, userId, outcome);
  }

  scheduleDisconnect(userId: string) {
    setTimeout(() => {
      if (this.notificationsGateway.isUserOnline(userId)) return;
      const callId = this.callByUser.get(userId);
      if (!callId) return;
      const call = this.calls.get(callId);
      if (!call || call.status === 'ended') return;
      const outcome = call.status === 'connected' ? 'disconnected' : 'cancelled';
      void this.finish(callId, userId, outcome);
    }, 1500);
  }

  private async finish(
    callId: string,
    actorId: string,
    outcome: 'completed' | 'declined' | 'cancelled' | 'no-answer' | 'disconnected',
  ) {
    const call = this.calls.get(callId);
    if (!call || call.status === 'ended' || call.logged) {
      return { ok: true, duplicate: true };
    }
    if (outcome === 'no-answer' && call.status !== 'ringing') {
      return { ok: true, duplicate: true };
    }
    this.clearTimer(call);
    const durationSeconds =
      call.connectedAt && (outcome === 'completed' || outcome === 'disconnected')
        ? Math.max(0, Math.round((Date.now() - call.connectedAt) / 1000))
        : undefined;
    call.status = 'ended';
    call.logged = true;
    this.callByUser.delete(call.callerId);
    this.callByUser.delete(call.calleeId);
    this.calls.delete(call.id);

    await this.chatService.recordCallLog({
      conversationId: call.conversationId,
      callerId: call.callerId,
      callId: call.id,
      outcome: outcome === 'disconnected' ? 'completed' : outcome,
      durationSeconds,
    });

    this.notificationsGateway.emitToUsers(
      [call.callerId, call.calleeId],
      'call:ended',
      {
        callId: call.id,
        conversationId: call.conversationId,
        outcome,
        durationSeconds: durationSeconds ?? 0,
        actorId,
      },
    );
    return { ok: true, outcome };
  }

  private clearTimer(call: CallSession) {
    if (call.timer) {
      clearTimeout(call.timer);
      call.timer = undefined;
    }
  }
}
