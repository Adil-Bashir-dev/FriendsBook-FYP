import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { chatApi } from '../../services/api';
import { getAppSocket } from '../../services/socket';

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
};

function getToken(getState) {
  return getState().auth.accessToken;
}

function recomputeUnread(conversations) {
  return (conversations || []).reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0,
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
    { conversationId, recipientId, content, imageUrl },
    { rejectWithValue },
  ) => {
    const socket = getAppSocket();
    if (!socket?.connected) {
      return rejectWithValue('Chat is currently unavailable. Please try again later.');
    }
    const clientMessageId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      socket.timeout(8000).emit(
        'chat:send',
        {
          conversationId,
          recipientId,
          content,
          imageUrl,
          clientMessageId,
        },
        (err, response) => {
          if (err) {
            resolve(
              rejectWithValue(
                'Chat is currently unavailable. Please try again later.',
              ),
            );
            return;
          }
          if (!response?.ok) {
            resolve(
              rejectWithValue(response?.error || 'Failed to send message'),
            );
            return;
          }
          resolve(response);
        },
      );
    });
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
    setActiveConversation(state, action) {
      state.activeConversationId = action.payload || null;
    },
    chatMessageReceived(state, action) {
      const { message, conversationId, currentUserId } = action.payload || {};
      if (!message || !conversationId) return;
      const list = state.messagesByConversation[conversationId] || [];
      if (list.some((m) => m.id === message.id)) return;
      state.messagesByConversation[conversationId] = [...list, message];

      const idx = state.conversations.findIndex((c) => c.id === conversationId);
      if (idx >= 0) {
        const convo = { ...state.conversations[idx], lastMessage: message };
        if (
          state.activeConversationId !== conversationId &&
          message.senderId !== currentUserId
        ) {
          convo.unreadCount = (convo.unreadCount || 0) + 1;
        } else if (state.activeConversationId === conversationId) {
          convo.unreadCount = 0;
        }
        state.conversations = [
          convo,
          ...state.conversations.filter((c) => c.id !== conversationId),
        ];
      }
      state.totalUnread = recomputeUnread(state.conversations);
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
    typingUpdated(state, action) {
      const { conversationId, userId, isTyping } = action.payload || {};
      if (!conversationId) return;
      state.typingByConversation[conversationId] = isTyping
        ? { userId, at: Date.now() }
        : null;
    },
    resetChatState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadConversations.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(loadConversations.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.conversations = action.payload.conversations || [];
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
        state.activeConversationId = convo.id;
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
        if (before) {
          const merged = [...messages, ...existing];
          const seen = new Set();
          state.messagesByConversation[conversationId] = merged.filter((m) => {
            if (seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
          });
        } else {
          state.messagesByConversation[conversationId] = messages;
        }
      })
      .addCase(loadMessages.rejected, (state, action) => {
        state.messagesStatus = 'failed';
        state.error = action.payload || 'Failed to load messages';
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.error = action.payload || 'Failed to send message';
      });
  },
});

export const {
  clearChatMessages,
  setActiveConversation,
  chatMessageReceived,
  chatStatusReceived,
  presenceUpdated,
  typingUpdated,
  resetChatState,
} = chatSlice.actions;

export default chatSlice.reducer;
