import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { chatApi, friendsApi } from '../../services/api';
import { getAppSocket } from '../../services/socket';
import { withUpdatedUser } from '../../utils/patchUser';

const initialState = {
  conversations: [],
  activeConversationId: null,
  messagesByConversation: {},
  presenceByUser: {},
  typingByConversation: {},
  status: 'idle',
  messagesStatus: 'idle',
  error: null,
  info: null,
  totalUnread: 0,
  friendMatches: [],
  friendQuery: '',
  friendSearchStatus: 'idle',
  friendDirectory: [],
  friendDirectoryStatus: 'idle',
};

function byTime(a, b) {
  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

function mergeMessages(existing, incoming) {
  const byClient = new Map();
  for (const message of [...(existing || []), ...(incoming || [])]) {
    const key = message?.clientMessageId || message?.id;
    if (!key) continue;
    const previous = byClient.get(key);
    const incomingIsSaved = message.id && !String(message.id).startsWith('local-');
    const previousIsLocal = previous && String(previous.id).startsWith('local-');
    if (!previous || previousIsLocal || incomingIsSaved) {
      byClient.set(key, message);
    }
  }
  return [...byClient.values()].sort(byTime);
}

function getToken(getState) {
  return getState().auth.accessToken;
}

function applyDeletedPlaceholder(state, message) {
  const conversationId = message?.conversationId;
  const messageId = message?.id;
  if (!conversationId || !messageId) return;
  const placeholder = {
    ...message,
    deleted: true,
    content: '',
    imageUrl: null,
    videoUrl: null,
    audioUrl: null,
  };
  const list = state.messagesByConversation[conversationId] || [];
  const index = list.findIndex((item) => item.id === messageId);
  if (index >= 0) {
    const next = list.slice();
    next[index] = {
      ...placeholder,
      createdAt: list[index].createdAt || placeholder.createdAt,
      status: list[index].status || placeholder.status,
    };
    state.messagesByConversation[conversationId] = next;
    return;
  }
  state.messagesByConversation[conversationId] = [...list, placeholder].sort(byTime);
}

function recomputeUnread(conversations) {
  return (conversations || []).reduce(
    (sum, c) => sum + Math.max(0, c.unreadCount || 0),
    0,
  );
}

function withPresence(conversation, presenceByUser) {
  const userId = conversation?.otherUser?.id;
  if (!userId || !Object.prototype.hasOwnProperty.call(presenceByUser || {}, userId)) {
    return conversation;
  }
  return {
    ...conversation,
    otherOnline: presenceByUser[userId] === 'online',
  };
}

function mergeConversationLists(localList, serverList, activeId, presenceByUser) {
  const localById = new Map((localList || []).map((conversation) => [conversation.id, conversation]));
  const merged = (serverList || []).map((serverConvo) => {
    const local = localById.get(serverConvo.id);
    const serverTime = new Date(serverConvo.lastMessage?.createdAt || 0).getTime();
    const localTime = new Date(local?.lastMessage?.createdAt || 0).getTime();
    let next = serverConvo;
    if (local && localTime > serverTime) {
      next = {
        ...serverConvo,
        lastMessage: local.lastMessage,
        unreadCount: Math.max(0, local.unreadCount || 0),
      };
    }
    if (activeId && next.id === activeId) {
      next = { ...next, unreadCount: 0 };
    }
    return withPresence(next, presenceByUser);
  });
  const serverIds = new Set(merged.map((conversation) => conversation.id));
  const extras = (localList || [])
    .filter((conversation) => conversation?.id && !serverIds.has(conversation.id))
    .map((conversation) => withPresence(conversation, presenceByUser));
  return [...extras, ...merged].sort(
    (a, b) =>
      new Date(b.updatedAt || b.lastMessage?.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.lastMessage?.createdAt || 0).getTime(),
  );
}

export const loadConversations = createAsyncThunk(
  'chat/loadConversations',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await chatApi.listConversations(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const openConversationWithFriend = createAsyncThunk(
  'chat/openWithFriend',
  async (friendId, { getState, rejectWithValue }) => {
    try {
      return await chatApi.getOrCreateConversation(friendId, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadMessages = createAsyncThunk(
  'chat/loadMessages',
  async ({ conversationId, before }, { getState, rejectWithValue }) => {
    try {
      const data = await chatApi.listMessages(
        conversationId,
        { before, limit: 30 },
        getToken(getState),
      );
      return { conversationId, ...data };
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const sendChatMessage = createAsyncThunk(
  'chat/send',
  async (
    { conversationId, recipientId, content, imageUrl, videoUrl, audioUrl },
    { dispatch, getState, rejectWithValue },
  ) => {
    const socket = getAppSocket();
    const currentUserId = getState().auth.user?.id;
    const clientMessageId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (conversationId && currentUserId) {
      dispatch(
        chatMessageReceived({
          message: {
            id: `local-${clientMessageId}`,
            clientMessageId,
            conversationId,
            senderId: currentUserId,
            content: content || '',
            imageUrl: imageUrl || null,
            videoUrl: videoUrl || null,
            audioUrl: audioUrl || null,
            status: 'sent',
            createdAt: new Date().toISOString(),
            pending: true,
          },
          conversationId,
          currentUserId,
        }),
      );
    }
    const fail = (message) => {
      dispatch(chatMessageFailed({ conversationId, clientMessageId }));
      return rejectWithValue(message);
    };
    if (!socket?.connected) {
      return fail('Chat is currently unavailable. Please try again later.');
    }
    return new Promise((resolve) => {
      socket.timeout(8000).emit(
        'chat:send',
        {
          conversationId,
          recipientId,
          content,
          imageUrl,
          videoUrl,
          audioUrl,
          clientMessageId,
        },
        (err, response) => {
          if (err) {
            resolve(fail('Chat is currently unavailable. Please try again later.'));
            return;
          }
          if (!response?.ok) {
            resolve(fail(response?.error || 'Failed to send message'));
            return;
          }
          resolve(response);
        },
      );
    });
  },
);

export const loadChatFriendDirectory = createAsyncThunk(
  'chat/friendDirectory',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await friendsApi.listFriends(getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const searchChatFriends = createAsyncThunk(
  'chat/searchFriends',
  async (q, { getState, rejectWithValue }) => {
    try {
      return await chatApi.searchFriends(q, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loadConversationIfMissing = createAsyncThunk(
  'chat/loadIfMissing',
  async (conversationId, { getState, dispatch }) => {
    if (!conversationId) return null;
    const known = getState().chat.conversations.some((c) => c.id === conversationId);
    if (known) return null;
    return dispatch(loadConversations());
  },
);

export const editChatMessage = createAsyncThunk(
  'chat/edit',
  async ({ messageId, content }, { rejectWithValue }) => {
    const socket = getAppSocket();
    if (!socket?.connected) {
      return rejectWithValue('Chat is currently unavailable. Please try again later.');
    }
    return new Promise((resolve) => {
      socket.timeout(8000).emit('chat:edit', { messageId, content }, (err, response) => {
        if (err || !response?.ok) {
          resolve(rejectWithValue(response?.error || 'Failed to edit message'));
          return;
        }
        resolve(response);
      });
    });
  },
);

export const deleteChatMessage = createAsyncThunk(
  'chat/delete',
  async ({ messageId }, { rejectWithValue }) => {
    const socket = getAppSocket();
    if (!socket?.connected) {
      return rejectWithValue('Chat is currently unavailable. Please try again later.');
    }
    return new Promise((resolve) => {
      socket.timeout(8000).emit('chat:delete', { messageId }, (err, response) => {
        if (err || !response?.ok) {
          resolve(rejectWithValue(response?.error || 'Failed to delete message'));
          return;
        }
        resolve(response);
      });
    });
  },
);

export const uploadChatAudio = createAsyncThunk(
  'chat/uploadAudio',
  async ({ file, durationSeconds }, { getState, rejectWithValue }) => {
    try {
      return await chatApi.uploadAudio(file, durationSeconds, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const uploadChatVideo = createAsyncThunk(
  'chat/uploadVideo',
  async (file, { getState, rejectWithValue }) => {
    try {
      return await chatApi.uploadVideo(file, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const uploadChatImage = createAsyncThunk(
  'chat/uploadImage',
  async (file, { getState, rejectWithValue }) => {
    try {
      return await chatApi.uploadImage(file, getToken(getState));
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    clearChatMessages(state) {
      state.error = null;
      state.info = null;
    },
    userProfileUpdated(state, action) {
      const user = action.payload?.user;
      if (!user?.id) return;
      const patch = (person) => withUpdatedUser(person, user);
      state.conversations = state.conversations.map((conversation) => ({
        ...conversation,
        otherUser: patch(conversation.otherUser),
      }));
      state.friendDirectory = state.friendDirectory.map(patch);
      state.friendMatches = (state.friendMatches || []).map(patch);
    },
    setActiveConversation(state, action) {
      const conversationId = action.payload || null;
      state.activeConversationId = conversationId;
      if (!conversationId) return;
      state.conversations = state.conversations.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, unreadCount: 0 }
          : conversation,
      );
      state.totalUnread = recomputeUnread(state.conversations);
    },
    chatMessageReceived(state, action) {
      const { message, conversationId, currentUserId } = action.payload || {};
      if (!message || !conversationId) return;
      const list = state.messagesByConversation[conversationId] || [];
      const already = list.some((item) => item.id === message.id);
      const pendingIndex = list.findIndex(
        (item) =>
          message.clientMessageId &&
          item.clientMessageId === message.clientMessageId,
      );
      if (already && pendingIndex < 0) return;
      if (pendingIndex >= 0) {
        const next = list.slice();
        next[pendingIndex] = message;
        state.messagesByConversation[conversationId] = next.sort(byTime);
      } else {
        state.messagesByConversation[conversationId] = [...list, message].sort(byTime);
      }

      const isNewIncoming =
        pendingIndex < 0 &&
        !already &&
        message.senderId !== currentUserId &&
        !String(message.id).startsWith('local-');
      const idx = state.conversations.findIndex((c) => c.id === conversationId);
      if (idx >= 0) {
        const convo = { ...state.conversations[idx], lastMessage: message };
        if (isNewIncoming && state.activeConversationId !== conversationId) {
          convo.unreadCount = Math.max(0, convo.unreadCount || 0) + 1;
        } else if (state.activeConversationId === conversationId && isNewIncoming) {
          convo.unreadCount = 0;
        }
        state.conversations = [
          convo,
          ...state.conversations.filter((c) => c.id !== conversationId),
        ];
      }
      state.totalUnread = recomputeUnread(state.conversations);
    },
    chatMessageUpdated(state, action) {
      const message = action.payload?.message;
      const conversationId = message?.conversationId || action.payload?.conversationId;
      if (!message?.id || !conversationId) return;
      const list = state.messagesByConversation[conversationId] || [];
      state.messagesByConversation[conversationId] = list.map((item) =>
        item.id === message.id ? { ...item, ...message } : item,
      );
      const idx = state.conversations.findIndex((conversation) => conversation.id === conversationId);
      if (idx >= 0 && state.conversations[idx].lastMessage?.id === message.id) {
        state.conversations[idx] = {
          ...state.conversations[idx],
          lastMessage: { ...state.conversations[idx].lastMessage, ...message },
        };
      }
    },
    chatMessageDeleted(state, action) {
      const { conversationId, messageId, message, lastMessage, unreadByUser, currentUserId } =
        action.payload || {};
      if (!conversationId || !messageId) return;
      applyDeletedPlaceholder(
        state,
        message || { id: messageId, conversationId, deleted: true, content: '' },
      );
      const idx = state.conversations.findIndex((conversation) => conversation.id === conversationId);
      if (idx >= 0) {
        const next = { ...state.conversations[idx] };
        if (Object.prototype.hasOwnProperty.call(action.payload, 'lastMessage')) {
          next.lastMessage = lastMessage;
        }
        if (currentUserId && unreadByUser && unreadByUser[currentUserId] != null) {
          next.unreadCount = Math.max(0, unreadByUser[currentUserId] || 0);
        }
        state.conversations[idx] = next;
      }
      state.totalUnread = recomputeUnread(state.conversations);
    },
    chatMessageFailed(state, action) {
      const { conversationId, clientMessageId } = action.payload || {};
      if (!conversationId || !clientMessageId) return;
      const list = state.messagesByConversation[conversationId] || [];
      const remaining = list.filter(
        (item) => item.clientMessageId !== clientMessageId,
      );
      state.messagesByConversation[conversationId] = remaining;
      const idx = state.conversations.findIndex((c) => c.id === conversationId);
      if (
        idx >= 0 &&
        state.conversations[idx].lastMessage?.clientMessageId === clientMessageId
      ) {
        state.conversations[idx] = {
          ...state.conversations[idx],
          lastMessage: remaining[remaining.length - 1] || null,
        };
      }
    },
    chatSyncReceived(state, action) {
      const conversations = action.payload?.conversations;
      if (Array.isArray(conversations) && conversations.length) {
        state.conversations = mergeConversationLists(
          state.conversations,
          conversations,
          state.activeConversationId,
          state.presenceByUser,
        );
        state.totalUnread = recomputeUnread(state.conversations);
      }
      for (const message of action.payload?.messages || []) {
        if (!message?.deleted) continue;
        applyDeletedPlaceholder(state, message);
        const idx = state.conversations.findIndex(
          (conversation) => conversation.id === message.conversationId,
        );
        if (idx >= 0 && state.conversations[idx].lastMessage?.id === message.id) {
          state.conversations[idx] = {
            ...state.conversations[idx],
            lastMessage: {
              ...state.conversations[idx].lastMessage,
              ...message,
              deleted: true,
              content: '',
              imageUrl: null,
              videoUrl: null,
              audioUrl: null,
            },
          };
        }
      }
      for (const message of action.payload?.messages || []) {
        const conversationId = message?.conversationId;
        if (!conversationId || message.deleted) continue;
        const list = state.messagesByConversation[conversationId] || [];
        state.messagesByConversation[conversationId] = mergeMessages(list, [message]);
        const idx = state.conversations.findIndex((conversation) => conversation.id === conversationId);
        if (idx >= 0 && state.conversations[idx].lastMessage?.id === message.id) {
          state.conversations[idx] = {
            ...state.conversations[idx],
            lastMessage: { ...state.conversations[idx].lastMessage, ...message },
          };
        }
      }
    },
    clearFriendMatches(state) {
      state.friendMatches = [];
      state.friendQuery = '';
      state.friendSearchStatus = 'idle';
    },
    chatStatusReceived(state, action) {
      const { conversationId, status, messageId, messageIds } = action.payload || {};
      if (!conversationId || !status) return;
      const ids = messageIds || (messageId ? [messageId] : []);
      const list = state.messagesByConversation[conversationId] || [];
      state.messagesByConversation[conversationId] = list.map((m) =>
        ids.includes(m.id) ? { ...m, status } : m,
      );
      if (status === 'seen') {
        const idx = state.conversations.findIndex((c) => c.id === conversationId);
        if (idx >= 0 && state.activeConversationId === conversationId) {
          state.conversations[idx] = {
            ...state.conversations[idx],
            unreadCount: 0,
          };
          state.totalUnread = recomputeUnread(state.conversations);
        }
      }
    },
    presenceUpdated(state, action) {
      const { userId, status } = action.payload || {};
      if (!userId) return;
      state.presenceByUser[userId] = status;
      state.conversations = state.conversations.map((c) =>
        c.otherUser?.id === userId
          ? { ...c, otherOnline: status === 'online' }
          : c,
      );
    },
    presenceSnapshot(state, action) {
      const onlineUserIds = action.payload?.onlineUserIds || [];
      for (const userId of onlineUserIds) {
        state.presenceByUser[userId] = 'online';
      }
      const online = new Set(onlineUserIds);
      state.conversations = state.conversations.map((conversation) =>
        online.has(conversation.otherUser?.id)
          ? { ...conversation, otherOnline: true }
          : conversation,
      );
    },
    typingUpdated(state, action) {
      const { conversationId, userId, isTyping } = action.payload || {};
      if (!conversationId) return;
      state.typingByConversation[conversationId] = isTyping
        ? { userId, at: Date.now() }
        : null;
    },
    conversationHiddenForUser(state, action) {
      const otherId = String(action.payload || '');
      const removedIds = new Set(
        state.conversations
          .filter((conversation) => String(conversation.otherUser?.id) === otherId)
          .map((conversation) => conversation.id),
      );
      state.conversations = state.conversations.filter(
        (conversation) => !removedIds.has(conversation.id),
      );
      removedIds.forEach((id) => {
        delete state.messagesByConversation[id];
        delete state.typingByConversation[id];
      });
      if (removedIds.has(state.activeConversationId)) {
        state.activeConversationId = null;
      }
      state.friendDirectory = state.friendDirectory.filter(
        (person) => String(person.id) !== otherId,
      );
      state.totalUnread = recomputeUnread(state.conversations);
    },
    resetChatState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadConversations.pending, (state) => {
        if (state.conversations.length === 0) state.status = 'loading';
      })
      .addCase(loadConversations.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.conversations = mergeConversationLists(
          state.conversations,
          action.payload.conversations || [],
          state.activeConversationId,
          state.presenceByUser,
        );
        state.totalUnread = recomputeUnread(state.conversations);
      })
      .addCase(loadConversations.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Failed to load conversations';
      })
      .addCase(openConversationWithFriend.fulfilled, (state, action) => {
        const convo = action.payload.conversation;
        if (!convo) return;
        state.conversations = [
          convo,
          ...state.conversations.filter((c) => c.id !== convo.id),
        ];
        state.totalUnread = recomputeUnread(state.conversations);
      })
      .addCase(openConversationWithFriend.rejected, (state, action) => {
        state.error = action.payload || 'Cannot open chat';
      })
      .addCase(loadMessages.pending, (state) => {
        state.messagesStatus = 'loading';
      })
      .addCase(loadMessages.fulfilled, (state, action) => {
        state.messagesStatus = 'succeeded';
        const { conversationId, messages, before } = action.payload;
        const existing = state.messagesByConversation[conversationId] || [];
        state.messagesByConversation[conversationId] = mergeMessages(existing, messages);
      })
      .addCase(loadMessages.rejected, (state, action) => {
        state.messagesStatus = 'failed';
        state.error = action.payload || 'Failed to load messages';
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.error = action.payload || 'Failed to send message';
      })
      .addCase(editChatMessage.rejected, (state, action) => {
        state.error = action.payload || 'Failed to edit message';
      })
      .addCase(deleteChatMessage.rejected, (state, action) => {
        state.error = action.payload || 'Failed to delete message';
      })
      .addCase(uploadChatImage.rejected, (state, action) => {
        state.error = action.payload || 'Failed to upload image';
      })
      .addCase(uploadChatVideo.rejected, (state, action) => {
        state.error = action.payload || 'Failed to upload video';
      })
      .addCase(uploadChatAudio.rejected, (state, action) => {
        state.error = action.payload || 'Failed to upload audio';
      })
      .addCase(loadChatFriendDirectory.pending, (state) => {
        if (state.friendDirectory.length === 0) {
          state.friendDirectoryStatus = 'loading';
        }
      })
      .addCase(loadChatFriendDirectory.fulfilled, (state, action) => {
        state.friendDirectory = action.payload.friends || [];
        state.friendDirectoryStatus = 'ready';
      })
      .addCase(loadChatFriendDirectory.rejected, (state, action) => {
        state.friendDirectoryStatus = 'failed';
        state.error = action.payload || 'Failed to load friends';
      })
      .addCase(searchChatFriends.pending, (state, action) => {
        state.friendQuery = action.meta.arg;
        state.friendSearchStatus = 'loading';
      })
      .addCase(searchChatFriends.fulfilled, (state, action) => {
        if (action.meta.arg !== state.friendQuery) return;
        state.friendMatches = action.payload.users || [];
        state.friendSearchStatus = 'ready';
      })
      .addCase(searchChatFriends.rejected, (state, action) => {
        if (action.meta.arg !== state.friendQuery) return;
        state.error = action.payload || 'Failed to search friends';
      });
  },
});

export const {
  userProfileUpdated: chatUserUpdated,
  clearChatMessages,
  setActiveConversation,
  chatMessageReceived,
  chatMessageUpdated,
  chatMessageDeleted,
  chatMessageFailed,
  chatSyncReceived,
  clearFriendMatches,
  chatStatusReceived,
  presenceUpdated,
  presenceSnapshot,
  typingUpdated,
  conversationHiddenForUser,
  resetChatState,
} = chatSlice.actions;

export default chatSlice.reducer;
