import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
import {
  clearChatMessages,
  loadChatFriendDirectory,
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

function PersonAvatar({ user, online }) {
  const name = user?.fullName || 'User';
  return (
    <span
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-xs font-semibold text-slate-700 ${
        online ? 'ring-2 ring-emerald-500' : ''
      }`}
    >
      {user?.profilePicture ? (
        <img src={user.profilePicture} alt="" className="h-full w-full object-cover" />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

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
    friendDirectory,
    friendDirectoryStatus,
    presenceByUser,
  } = useSelector((state) => state.chat);

  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [sending, setSending] = useState(false);
  const typingTimer = useRef(null);
  const bottomRef = useRef(null);
  const lastAckRef = useRef(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(clearChatMessages());
    dispatch(loadConversations());
    dispatch(loadChatFriendDirectory());
  }, [accessToken, dispatch, navigate]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      dispatch(setActiveConversation(null));
      getAppSocket()?.emit('chat:active', { conversationId: null });
    };
  }, [dispatch]);

  useEffect(() => {
    if (!friendParam || !accessToken) return;
    dispatch(openConversationWithFriend(friendParam)).then((result) => {
      if (!aliveRef.current) return;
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
  const friendMatches = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return [];
    return friendDirectory.filter((person) =>
      (person.fullName || '').toLowerCase().includes(needle),
    );
  }, [filter, friendDirectory]);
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

  const searching = filter.trim().length > 0;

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
    }
  };

  const onImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConversationId || sending) return;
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
  };

  const openFriend = async (friendId) => {
    const result = await dispatch(openConversationWithFriend(friendId));
    if (!aliveRef.current || !openConversationWithFriend.fulfilled.match(result)) return;
    const id = result.payload.conversation?.id;
    if (!id) return;
    setFilter('');
    dispatch(setActiveConversation(id));
    getAppSocket()?.emit('chat:active', { conversationId: id });
    dispatch(loadMessages({ conversationId: id }));
  };

  return (
    <AppShell title="Messages">
      <Alert type="error" message={error} />

      <div className="grid h-[70vh] min-h-[28rem] grid-rows-2 gap-4 md:grid-cols-[240px_minmax(0,1fr)] md:grid-rows-1">
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-white/90 p-3 ring-1 ring-slate-200">
          <input
            className="mb-3 w-full shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Search chats"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {status === 'loading' && conversations.length === 0 ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : null}
          {!searching && status !== 'loading' && conversations.length === 0 ? (
            <p className="text-sm text-slate-500">No conversations yet.</p>
          ) : null}
          {searching && friendDirectoryStatus !== 'loading' && friendMatches.length === 0 ? (
            <p className="text-sm text-slate-500">No friends match.</p>
          ) : null}
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {searching
              ? friendMatches.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      onClick={() => openFriend(person.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100"
                    >
                      <PersonAvatar
                        user={person}
                        online={presenceByUser[person.id] === 'online'}
                      />
                      <span className="min-w-0 truncate font-medium text-slate-900">
                        {person.fullName || 'User'}
                      </span>
                    </button>
                  </li>
                ))
              : conversations.map((c) => (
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
                  <div className="flex items-center gap-2">
                    <PersonAvatar user={c.otherUser} online={c.otherOnline} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">
                          {c.otherUser?.fullName || 'User'}
                        </span>
                        {c.lastMessage?.createdAt ? (
                          <span
                            className={`shrink-0 text-[10px] ${
                              c.id === activeConversationId
                                ? 'text-white/70'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatTimestamp(c.lastMessage.createdAt)}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`mt-0.5 block truncate text-xs ${
                          c.id === activeConversationId
                            ? 'text-white/70'
                            : 'text-slate-500'
                        }`}
                      >
                        {c.lastMessage?.content ||
                          (c.lastMessage?.imageUrl ? 'Image' : 'No messages')}
                      </span>
                    </span>
                    {c.unreadCount > 0 ? (
                      <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-semibold text-white">
                        {c.unreadCount}
                      </span>
                    ) : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200">
          {!active ? (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-slate-500">
              Select a friend conversation to start chatting.
            </div>
          ) : (
            <>
              <header className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-3">
                <PersonAvatar user={active.otherUser} online={active.otherOnline} />
                <div>
                  <p className="font-semibold text-slate-900">
                    {active.otherUser?.fullName || 'User'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {active.otherOnline ? 'Online' : 'Offline'}
                    {typing?.userId && typing.userId !== user?.id
                      ? ' · Typing…'
                      : ''}
                  </p>
                </div>
              </header>

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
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
                className="flex shrink-0 items-center gap-2 border-t border-slate-100 p-3"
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
