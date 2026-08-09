import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
import {
  clearChatMessages,
  loadConversations,
  loadMessages,
  openConversationWithFriend,
  sendChatMessage,
  setActiveConversation,
  uploadChatImage,
} from '../features/chat/chatSlice';
import { getAppSocket } from '../services/socket';
import { formatTimestamp } from '../utils/time';

const TYPING_HIDE_MS = 3000;

function statusTicks(status) {
  if (status === 'seen') return '✓✓';
  if (status === 'delivered') return '✓✓';
  return '✓';
}

function ChatPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const friendParam = params.get('friend');
  const { accessToken, user } = useSelector((state) => state.auth);
  const {
    conversations,
    activeConversationId,
    messagesByConversation,
    typingByConversation,
    status,
    error,
    messagesStatus,
  } = useSelector((state) => state.chat);

  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [sending, setSending] = useState(false);
  const typingTimer = useRef(null);
  const bottomRef = useRef(null);
  const lastAckRef = useRef(null);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(clearChatMessages());
    dispatch(loadConversations());
  }, [accessToken, dispatch, navigate]);

  useEffect(() => {
    if (!friendParam || !accessToken) return;
    dispatch(openConversationWithFriend(friendParam)).then((result) => {
      if (openConversationWithFriend.fulfilled.match(result)) {
        const id = result.payload.conversation?.id;
        if (id) {
          dispatch(setActiveConversation(id));
          getAppSocket()?.emit('chat:active', { conversationId: id });
          dispatch(loadMessages({ conversationId: id }));
        }
      }
    });
  }, [friendParam, accessToken, dispatch]);

  const active = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId],
  );
  const messages = messagesByConversation[activeConversationId] || [];
  const typing = typingByConversation[activeConversationId];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversationId]);

  useEffect(() => {
    if (!activeConversationId || !messages.length) return;
    const last = messages[messages.length - 1];
    if (!last || last.senderId === user?.id) return;
    if (lastAckRef.current === last.id) return;
    lastAckRef.current = last.id;
    getAppSocket()?.emit('chat:ack-seen', {
      conversationId: activeConversationId,
      upToMessageId: last.id,
    });
  }, [messages, activeConversationId, user?.id]);

  if (!accessToken) return null;

  const filtered = conversations.filter((c) => {
    const name = c.otherUser?.fullName || '';
    return name.toLowerCase().includes(filter.toLowerCase());
  });

  const selectConversation = (id) => {
    dispatch(setActiveConversation(id));
    getAppSocket()?.emit('chat:active', { conversationId: id });
    dispatch(loadMessages({ conversationId: id }));
  };

  const emitTyping = (isTyping) => {
    if (!activeConversationId) return;
    getAppSocket()?.emit('chat:typing', {
      conversationId: activeConversationId,
      isTyping,
    });
  };

  const onDraftChange = (value) => {
    setDraft(value);
    emitTyping(true);
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      emitTyping(false);
    }, TYPING_HIDE_MS);
  };

  const onSend = async (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !activeConversationId) return;
    setSending(true);
    emitTyping(false);
    const result = await dispatch(
      sendChatMessage({
        conversationId: activeConversationId,
        content: text,
      }),
    );
    setSending(false);
    if (sendChatMessage.fulfilled.match(result)) {
      setDraft('');
      dispatch(loadMessages({ conversationId: activeConversationId }));
      dispatch(loadConversations());
    }
  };

  const onImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConversationId) return;
    setSending(true);
    const uploaded = await dispatch(uploadChatImage(file));
    if (uploadChatImage.rejected.match(uploaded)) {
      setSending(false);
      return;
    }
    await dispatch(
      sendChatMessage({
        conversationId: activeConversationId,
        content: '',
        imageUrl: uploaded.payload.imageUrl,
      }),
    );
    setSending(false);
    dispatch(loadMessages({ conversationId: activeConversationId }));
    dispatch(loadConversations());
  };

  return (
    <AppShell title="Messages">
      <Alert type="error" message={error} />

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <aside className="rounded-2xl bg-white/90 p-3 ring-1 ring-slate-200">
          <input
            className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Search chats"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {status === 'loading' ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : null}
          {status !== 'loading' && filtered.length === 0 ? (
            <p className="text-sm text-slate-500">No conversations yet.</p>
          ) : null}
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
            {filtered.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => selectConversation(c.id)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                    c.id === activeConversationId
                      ? 'bg-slate-900 text-white'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {c.otherUser?.fullName || 'User'}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        c.otherOnline ? 'bg-emerald-400' : 'bg-slate-400'
                      }`}
                    />
                  </div>
                  <p
                    className={`mt-0.5 truncate text-xs ${
                      c.id === activeConversationId
                        ? 'text-white/70'
                        : 'text-slate-500'
                    }`}
                  >
                    {c.lastMessage?.content ||
                      (c.lastMessage?.imageUrl ? 'Image' : 'No messages')}
                  </p>
                  {c.unreadCount > 0 ? (
                    <span className="mt-1 inline-block rounded-full bg-rose-500 px-2 text-[10px] text-white">
                      {c.unreadCount}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="flex min-h-[420px] flex-col rounded-2xl bg-white/90 ring-1 ring-slate-200">
          {!active ? (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-slate-500">
              Select a friend conversation to start chatting.
            </div>
          ) : (
            <>
              <header className="border-b border-slate-100 px-4 py-3">
                <p className="font-semibold text-slate-900">
                  {active.otherUser?.fullName || 'User'}
                </p>
                <p className="text-xs text-slate-500">
                  {active.otherOnline ? 'Online' : 'Offline'}
                  {typing?.userId && typing.userId !== user?.id
                    ? ' · Typing…'
                    : ''}
                </p>
              </header>

              <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
                {messagesStatus === 'loading' && messages.length === 0 ? (
                  <p className="text-sm text-slate-500">Loading messages…</p>
                ) : null}
                {messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                          mine
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {m.imageUrl ? (
                          <img
                            src={m.imageUrl}
                            alt=""
                            className="mb-1 max-h-48 rounded-lg"
                          />
                        ) : null}
                        {m.content ? <p>{m.content}</p> : null}
                        <p
                          className={`mt-1 text-[10px] ${
                            mine ? 'text-white/70' : 'text-slate-500'
                          }`}
                        >
                          {formatTimestamp(m.createdAt)}
                          {mine ? ` · ${statusTicks(m.status)}` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form
                className="flex items-center gap-2 border-t border-slate-100 p-3"
                onSubmit={onSend}
              >
                <label className="cursor-pointer rounded-lg border px-3 py-2 text-xs">
                  Image
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    onChange={onImage}
                  />
                </label>
                <input
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => onDraftChange(e.target.value)}
                  placeholder="Write a message…"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default ChatPage;
