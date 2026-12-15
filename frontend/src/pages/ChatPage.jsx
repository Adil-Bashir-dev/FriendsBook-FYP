import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Image as ImageIcon,
  MessageCircle,
  Mic,
  MoreVertical,
  Pencil,
  Phone,
  Smile,
  Trash2,
  Video,
} from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import ProfileImage from '../components/ProfileImage';
import { nameInitials } from '../utils/nameInitials';
import AppShell from '../components/layout/AppShell';
import Toasts from '../components/ui/Toasts';
import EmptyState from '../components/ui/EmptyState';
import { RowSkeleton } from '../components/ui/Skeleton';
import {
  clearChatMessages,
  clearFriendMatches,
  loadChatFriendDirectory,
  loadConversations,
  searchChatFriends,
  deleteChatMessage,
  editChatMessage,
  loadMessages,
  openConversationWithFriend,
  sendChatMessage,
  setActiveConversation,
  uploadChatAudio,
  uploadChatImage,
  uploadChatVideo,
} from '../features/chat/chatSlice';
import { formatCallLog, requestOutgoingCall } from '../features/calls/callSession';
import { getAppSocket } from '../services/socket';
import { dayLabel, formatTimestamp } from '../utils/time';

const TYPING_HIDE_MS = 3000;
const CHAT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const CHAT_VIDEO_MAX_BYTES = 10 * 1024 * 1024;
const CHAT_VIDEO_MAX_SECONDS = 30;
const CHAT_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
const CHAT_AUDIO_MAX_SECONDS = 60;
const AUDIO_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
];
const AUDIO_EXT_MIME = {
  mp3: 'audio/mpeg',
  mpeg: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  webm: 'audio/webm',
};

function shareableAudioFile(file) {
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  let mime = (file.type || '').split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPES.includes(mime)) mime = AUDIO_EXT_MIME[ext] || '';
  if (!AUDIO_TYPES.includes(mime)) return null;
  if ((file.type || '').split(';')[0].trim().toLowerCase() === mime) return file;
  return new File([file], file.name || `audio.${ext || 'mp3'}`, { type: mime });
}

function readLocalAudioDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unread'));
    };
    audio.src = url;
  });
}

function readLocalVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unread'));
    };
    video.src = url;
  });
}
const EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎',
  '😉', '🤔', '😅', '😢', '😭', '😡', '👍', '👏',
  '🙏', '🔥', '❤️', '💙', '✨', '🎉', '💯', '🤝',
];

function PersonAvatar({ user, online }) {
  const name = user?.fullName || 'User';
  return (
    <span
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-xs font-semibold text-slate-700 ${
        online ? 'ring-2 ring-emerald-500' : ''
      }`}
    >
      <ProfileImage src={user?.profilePicture} className="h-full w-full object-cover">
        {nameInitials(name)}
      </ProfileImage>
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
    friendMatches,
    friendSearchStatus,
    presenceByUser,
  } = useSelector((state) => state.chat);

  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingImage, setPendingImage] = useState(null);
  const [pendingPreview, setPendingPreview] = useState('');
  const [pendingVideo, setPendingVideo] = useState(null);
  const [pendingVideoPreview, setPendingVideoPreview] = useState('');
  const [pendingAudio, setPendingAudio] = useState(null);
  const [pendingAudioPreview, setPendingAudioPreview] = useState('');
  const [audioChecking, setAudioChecking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [videoChecking, setVideoChecking] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menuMessageId, setMenuMessageId] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [messageActionId, setMessageActionId] = useState(null);
  const typingTimer = useRef(null);
  const bottomRef = useRef(null);
  const lastAckRef = useRef(null);
  const aliveRef = useRef(true);
  const sendingRef = useRef(false);
  const draftRef = useRef(null);
  const emojiRef = useRef(null);
  const messageMenuRef = useRef(null);
  const pendingUrlRef = useRef('');
  const pendingVideoUrlRef = useRef('');
  const pendingAudioUrlRef = useRef('');
  const videoCheckRef = useRef(0);
  const audioCheckRef = useRef(0);
  const mediaRecorderRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordTimerRef = useRef(null);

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
      if (pendingUrlRef.current) URL.revokeObjectURL(pendingUrlRef.current);
      if (pendingVideoUrlRef.current) URL.revokeObjectURL(pendingVideoUrlRef.current);
      if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
      if (recordTimerRef.current) window.clearTimeout(recordTimerRef.current);
      recordStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      dispatch(setActiveConversation(null));
      getAppSocket()?.emit('chat:active', { conversationId: null });
    };
  }, [dispatch]);

  useEffect(() => {
    if (!menuMessageId) return undefined;
    const onPointer = (event) => {
      if (!messageMenuRef.current?.contains(event.target)) setMenuMessageId(null);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [menuMessageId]);

  useEffect(() => {
    if (!emojiOpen) return undefined;
    const onPointer = (event) => {
      if (!emojiRef.current?.contains(event.target)) setEmojiOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [emojiOpen]);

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
  useEffect(() => {
    const query = filter.trim();
    if (!query) {
      dispatch(clearFriendMatches());
      return undefined;
    }
    const timer = window.setTimeout(() => {
      dispatch(searchChatFriends(query));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filter, dispatch]);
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

  const clearPendingImage = () => {
    if (pendingUrlRef.current) URL.revokeObjectURL(pendingUrlRef.current);
    pendingUrlRef.current = '';
    setPendingImage(null);
    setPendingPreview('');
  };

  const clearPendingVideo = () => {
    if (pendingVideoUrlRef.current) URL.revokeObjectURL(pendingVideoUrlRef.current);
    pendingVideoUrlRef.current = '';
    setPendingVideo(null);
    setPendingVideoPreview('');
  };

  const clearPendingAudio = () => {
    if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
    pendingAudioUrlRef.current = '';
    setPendingAudio(null);
    setPendingAudioPreview('');
  };

  const selectConversation = (id) => {
    if (id !== activeConversationId) {
      clearPendingImage();
      clearPendingVideo();
      clearPendingAudio();
    }
    dispatch(setActiveConversation(id));
    getAppSocket()?.emit('chat:active', { conversationId: id });
    dispatch(loadMessages({ conversationId: id }));
  };

  /** Phones show one thing at a time: this goes back from the conversation to the list. */
  const closeConversation = () => {
    emitTyping(false);
    if (recording) stopRecording();
    dispatch(setActiveConversation(null));
    getAppSocket()?.emit('chat:active', { conversationId: null });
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

  const insertEmoji = (emoji) => {
    const el = draftRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    if (next.length > 2000) return;
    onDraftChange(next);
    const cursor = start + emoji.length;
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(cursor, cursor);
    });
  };

  const onSend = async (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (sendingRef.current || videoChecking || audioChecking || recording || !activeConversationId) {
      return;
    }
    if (!text && !pendingImage && !pendingVideo && !pendingAudio) return;
    sendingRef.current = true;
    setSending(true);
    emitTyping(false);
    let imageUrl;
    let videoUrl;
    let audioUrl;
    if (pendingImage) {
      const uploaded = await dispatch(uploadChatImage(pendingImage));
      if (uploadChatImage.rejected.match(uploaded)) {
        sendingRef.current = false;
        setSending(false);
        return;
      }
      imageUrl = uploaded.payload.imageUrl;
    }
    if (pendingVideo) {
      const uploaded = await dispatch(uploadChatVideo(pendingVideo));
      if (uploadChatVideo.rejected.match(uploaded)) {
        sendingRef.current = false;
        setSending(false);
        return;
      }
      videoUrl = uploaded.payload.videoUrl;
    }
    if (pendingAudio) {
      const uploaded = await dispatch(
        uploadChatAudio({
          file: pendingAudio.file,
          durationSeconds: pendingAudio.durationSeconds,
        }),
      );
      if (uploadChatAudio.rejected.match(uploaded)) {
        sendingRef.current = false;
        setSending(false);
        return;
      }
      audioUrl = uploaded.payload.audioUrl;
    }
    const result = await dispatch(
      sendChatMessage({
        conversationId: activeConversationId,
        content: text,
        imageUrl,
        videoUrl,
        audioUrl,
      }),
    );
    sendingRef.current = false;
    setSending(false);
    if (sendChatMessage.fulfilled.match(result)) {
      setDraft('');
      clearPendingImage();
      clearPendingVideo();
      clearPendingAudio();
      setAttachmentError('');
      setEmojiOpen(false);
    }
  };

  const onImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || sendingRef.current) return;
    const allowed = file.type === 'image/jpeg' || file.type === 'image/png';
    if (!allowed || file.size > CHAT_IMAGE_MAX_BYTES) return;
    clearPendingVideo();
    clearPendingAudio();
    setAttachmentError('');
    if (pendingUrlRef.current) URL.revokeObjectURL(pendingUrlRef.current);
    const url = URL.createObjectURL(file);
    pendingUrlRef.current = url;
    setPendingImage(file);
    setPendingPreview(url);
  };

  const onVideo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || sendingRef.current) return;
    const checkId = videoCheckRef.current + 1;
    videoCheckRef.current = checkId;
    if (file.type !== 'video/mp4') {
      setAttachmentError('Use an MP4 video up to 30 seconds and 10MB.');
      return;
    }
    if (file.size > CHAT_VIDEO_MAX_BYTES) {
      setAttachmentError('Video exceeds 10MB limit.');
      return;
    }
    setVideoChecking(true);
    setAttachmentError('');
    try {
      const duration = await readLocalVideoDuration(file);
      if (checkId !== videoCheckRef.current) return;
      if (!Number.isFinite(duration) || duration <= 0) {
        setAttachmentError(
          'Could not read the video duration. Use an MP4 up to 30 seconds.',
        );
        return;
      }
      if (duration > CHAT_VIDEO_MAX_SECONDS) {
        setAttachmentError('Video cannot exceed 30 seconds.');
        return;
      }
      clearPendingImage();
      clearPendingAudio();
      if (pendingVideoUrlRef.current) URL.revokeObjectURL(pendingVideoUrlRef.current);
      const url = URL.createObjectURL(file);
      pendingVideoUrlRef.current = url;
      setPendingVideo(file);
      setPendingVideoPreview(url);
      setAttachmentError('');
    } catch {
      if (checkId !== videoCheckRef.current) return;
      setAttachmentError(
        'Could not read the video duration. Use an MP4 up to 30 seconds.',
      );
    } finally {
      if (checkId === videoCheckRef.current) setVideoChecking(false);
    }
  };

  const attachAudio = async (file) => {
    const shareable = shareableAudioFile(file);
    if (!shareable) {
      setAttachmentError('Use an MP3, M4A, WAV, OGG, AAC, or WEBM file up to 60 seconds and 10MB.');
      return;
    }
    file = shareable;
    if (file.size > CHAT_AUDIO_MAX_BYTES) {
      setAttachmentError('Audio exceeds 10MB limit.');
      return;
    }
    const checkId = audioCheckRef.current + 1;
    audioCheckRef.current = checkId;
    setAudioChecking(true);
    setAttachmentError('');
    try {
      const duration = await readLocalAudioDuration(file);
      if (checkId !== audioCheckRef.current || !aliveRef.current) return;
      if (!Number.isFinite(duration) || duration <= 0) {
        setAttachmentError('Could not read the audio duration. Use audio up to 60 seconds.');
        return;
      }
      if (duration > CHAT_AUDIO_MAX_SECONDS) {
        setAttachmentError('Audio cannot exceed 60 seconds.');
        return;
      }
      clearPendingImage();
      clearPendingVideo();
      if (pendingAudioUrlRef.current) URL.revokeObjectURL(pendingAudioUrlRef.current);
      const url = URL.createObjectURL(file);
      pendingAudioUrlRef.current = url;
      setPendingAudio({ file, durationSeconds: duration });
      setPendingAudioPreview(url);
      setAttachmentError('');
    } catch {
      if (checkId !== audioCheckRef.current) return;
      setAttachmentError('Could not read the audio duration. Use audio up to 60 seconds.');
    } finally {
      if (checkId === audioCheckRef.current) setAudioChecking(false);
    }
  };

  const stopRecording = () => {
    if (recordTimerRef.current) window.clearTimeout(recordTimerRef.current);
    recordTimerRef.current = null;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    setRecording(false);
  };

  const startRecording = async () => {
    if (sendingRef.current || recording || audioChecking) return;
    setAttachmentError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAttachmentError('Audio recording is not supported in this browser.');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setAttachmentError('Microphone access is needed to record audio.');
      return;
    }
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    if (!mimeType) {
      stream.getTracks().forEach((track) => track.stop());
      setAttachmentError('Audio recording is not supported in this browser.');
      return;
    }
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
      const baseType = mimeType.split(';')[0];
      const extension = baseType.includes('mp4') ? 'm4a' : 'webm';
      const file = new File(chunks, `voice.${extension}`, { type: baseType });
      if (aliveRef.current) attachAudio(file);
    };
    mediaRecorderRef.current = recorder;
    recordStreamRef.current = stream;
    setRecording(true);
    recorder.start();
    recordTimerRef.current = window.setTimeout(() => stopRecording(), CHAT_AUDIO_MAX_SECONDS * 1000);
  };

  const onSaveEdit = async (event) => {
    event.preventDefault();
    if (!editingMessageId || messageActionId) return;
    const current = messages.find((item) => item.id === editingMessageId);
    const hasMedia = Boolean(current?.imageUrl || current?.videoUrl || current?.audioUrl);
    const text = editDraft.trim();
    if (!hasMedia && !text) return;
    setMessageActionId(editingMessageId);
    const result = await dispatch(
      editChatMessage({ messageId: editingMessageId, content: text }),
    );
    setMessageActionId(null);
    if (editChatMessage.fulfilled.match(result)) {
      setEditingMessageId(null);
      setEditDraft('');
    }
  };

  const onDeleteMessage = async (messageId) => {
    if (messageActionId) return;
    setMenuMessageId(null);
    setMessageActionId(messageId);
    await dispatch(deleteChatMessage({ messageId }));
    setMessageActionId(null);
    if (editingMessageId === messageId) {
      setEditingMessageId(null);
      setEditDraft('');
    }
  };

  const openFriend = async (friendId) => {
    const result = await dispatch(openConversationWithFriend(friendId));
    if (!aliveRef.current || !openConversationWithFriend.fulfilled.match(result)) return;
    const id = result.payload.conversation?.id;
    if (!id) return;
    if (id !== activeConversationId) {
      clearPendingImage();
      clearPendingVideo();
      clearPendingAudio();
    }
    setFilter('');
    dispatch(setActiveConversation(id));
    getAppSocket()?.emit('chat:active', { conversationId: id });
    dispatch(loadMessages({ conversationId: id }));
  };

  return (
    <AppShell title="Messages">
      <Toasts>
        <Alert type="error" message={error} />
      </Toasts>

      <section className="overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200">
        <div className="bg-[linear-gradient(135deg,color-mix(in_srgb,var(--fb-accent)_18%,var(--fb-surface)),color-mix(in_srgb,var(--fb-glow)_10%,var(--fb-surface)))] px-4 py-4 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--fb-accent)] text-[color:var(--fb-on-accent)] shadow-[0_10px_24px_color-mix(in_srgb,var(--fb-accent)_35%,transparent)]">
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">Messages</h2>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                Chat with people on FriendsBook.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="grid h-[70vh] min-h-[28rem] grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
        <aside
          className={`min-h-0 flex-col overflow-hidden rounded-2xl bg-white/90 p-3 ring-1 ring-slate-200 ${
            active ? 'hidden md:flex' : 'flex'
          }`}
        >
          <input
            className="mb-3 w-full shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Search people"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {status === 'loading' && conversations.length === 0 ? (
            <RowSkeleton label="Loading conversations…" />
          ) : null}
          {!searching && status !== 'loading' && conversations.length === 0 ? (
            <EmptyState
              icon={MessageCircle}
              title="No conversations yet"
              text="Search for someone above to say hello."
            />
          ) : null}
          {searching && friendSearchStatus === 'ready' && friendMatches.length === 0 ? (
            <p className="text-sm text-slate-500">No people match.</p>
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
                        {c.lastMessage?.deleted
                          ? 'This message was deleted'
                          : c.lastMessage?.callLog
                            ? formatCallLog(c.lastMessage.callLog, user?.id)
                          : c.lastMessage?.content ||
                            (c.lastMessage?.imageUrl
                              ? 'Image'
                              : c.lastMessage?.videoUrl
                                ? 'Video'
                                : c.lastMessage?.audioUrl
                                  ? 'Audio'
                                  : 'No messages')}
                      </span>
                    </span>
                    {c.unreadCount > 0 ? (
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white">
                        {c.unreadCount}
                      </span>
                    ) : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section
          className={`min-h-0 flex-col overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200 ${
            active
              ? 'flex max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-[45] max-md:h-dvh max-md:rounded-none'
              : 'hidden md:flex'
          }`}
        >
          {!active ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={MessageCircle}
                title="Your messages"
                text="Select a conversation to start chatting."
              />
            </div>
          ) : (
            <>
              <header className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-3">
                <button
                  type="button"
                  aria-label="Back to conversations"
                  className="-ml-2 rounded-full p-2 text-slate-700 hover:bg-slate-100 md:hidden"
                  onClick={closeConversation}
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Audio call"
                  className="rounded-full p-2 text-slate-700 hover:bg-slate-100"
                  onClick={() =>
                    requestOutgoingCall({
                      conversationId: active.id,
                      recipient: active.otherUser,
                    })
                  }
                >
                  <Phone className="h-4 w-4" />
                </button>
                <PersonAvatar user={active.otherUser} online={active.otherOnline} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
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

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-3">
                {messagesStatus === 'loading' && messages.length === 0 ? (
                  <RowSkeleton label="Loading messages…" />
                ) : null}
                {messages.map((m, index) => {
                  const day = dayLabel(m.createdAt);
                  const newDay = day && day !== dayLabel(messages[index - 1]?.createdAt);
                  const mine = m.senderId === user?.id;
                  const hasText = Boolean((m.content || '').trim());
                  const canDelete =
                    mine &&
                    !m.deleted &&
                    m.id &&
                    !m.pending &&
                    !String(m.id).startsWith('local-');
                  const canEdit = canDelete && !m.callLog && hasText;
                  const canChange = canDelete;
                  return (
                    <Fragment key={m.id}>
                    {newDay ? (
                      <p className="py-2 text-center text-[11px] font-medium text-slate-500">
                        <span className="rounded-full bg-slate-100 px-3 py-1">{day}</span>
                      </p>
                    ) : null}
                    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`relative max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                          canChange ? 'pr-8' : ''
                        } ${
                          mine
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {canChange ? (
                          <div
                            className="absolute right-1 top-1"
                            ref={menuMessageId === m.id ? messageMenuRef : null}
                          >
                            <button
                              type="button"
                              aria-label="Message actions"
                              aria-expanded={menuMessageId === m.id}
                              className="rounded p-0.5 text-white/80 hover:bg-white/10"
                              onClick={() =>
                                setMenuMessageId((current) =>
                                  current === m.id ? null : m.id,
                                )
                              }
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                            {menuMessageId === m.id ? (
                              <div
                                role="menu"
                                className="absolute right-0 top-6 z-20 w-32 overflow-hidden rounded-xl bg-white py-1 text-slate-800 shadow-lg ring-1 ring-slate-200"
                              >
                                {canEdit ? (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100"
                                    onClick={() => {
                                      setMenuMessageId(null);
                                      setEditingMessageId(m.id);
                                      setEditDraft(m.content || '');
                                    }}
                                  >
                                    <Pencil className="h-4 w-4" />
                                    Edit
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-rose-600 hover:bg-slate-100"
                                  disabled={messageActionId === m.id}
                                  onClick={() => onDeleteMessage(m.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Delete
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        {m.deleted ? (
                          <p className="italic">This message was deleted</p>
                        ) : m.callLog ? (
                          <p className="flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5" />
                            {formatCallLog(m.callLog, user?.id)}
                          </p>
                        ) : null}
                        {!m.deleted && m.imageUrl ? (
                          <img
                            src={m.imageUrl}
                            alt=""
                            className="mb-1 max-h-48 rounded-lg"
                          />
                        ) : null}
                        {!m.deleted && m.videoUrl ? (
                          <video
                            src={m.videoUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="mb-1 max-h-48 rounded-lg"
                          />
                        ) : null}
                        {!m.deleted && m.audioUrl ? (
                          <audio
                            src={m.audioUrl}
                            controls
                            preload="metadata"
                            className="mb-1 max-w-full"
                          />
                        ) : null}
                        {editingMessageId === m.id ? (
                          <form onSubmit={onSaveEdit} className="space-y-1">
                            <input
                              className="w-full rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900"
                              maxLength={2000}
                              value={editDraft}
                              onChange={(event) => setEditDraft(event.target.value)}
                            />
                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={
                                  messageActionId === m.id ||
                                  (!(m.imageUrl || m.videoUrl || m.audioUrl) && !editDraft.trim())
                                }
                                className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-40"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="rounded px-2 py-1 text-xs text-white/80"
                                onClick={() => {
                                  setEditingMessageId(null);
                                  setEditDraft('');
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : !m.deleted && !m.callLog && m.content ? (
                          <p>{m.content}</p>
                        ) : null}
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
                    </Fragment>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {typing?.userId && typing.userId !== user?.id ? (
                <div className="shrink-0 px-4 pb-2">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-1 rounded-2xl bg-slate-100 px-3 py-2.5"
                  >
                    <span className="fb-typing-dot" />
                    <span className="fb-typing-dot" />
                    <span className="fb-typing-dot" />
                  </span>
                </div>
              ) : null}

              <div className="shrink-0 border-t border-slate-100">
                {attachmentError ? (
                  <p className="px-3 pt-3 text-xs text-rose-600">{attachmentError}</p>
                ) : null}
                {pendingPreview ? (
                  <div className="px-3 pt-3">
                    <div className="relative inline-block">
                      <img
                        src={pendingPreview}
                        alt=""
                        className="h-20 w-20 rounded-lg object-cover"
                      />
                      <button
                        type="button"
                        onClick={clearPendingImage}
                        disabled={sending}
                        className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-xs text-white"
                        aria-label="Remove image"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ) : null}
                {pendingVideoPreview ? (
                  <div className="px-3 pt-3">
                    <div className="relative inline-block">
                      <video
                        src={pendingVideoPreview}
                        className="h-20 w-28 rounded-lg bg-black object-cover"
                        muted
                        playsInline
                      />
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingVideo();
                          setAttachmentError('');
                        }}
                        disabled={sending}
                        className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-xs text-white"
                        aria-label="Remove video"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ) : null}
                {pendingAudioPreview ? (
                  <div className="px-3 pt-3">
                    <div className="flex items-center gap-2">
                      <audio src={pendingAudioPreview} controls preload="metadata" className="max-w-full" />
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingAudio();
                          setAttachmentError('');
                        }}
                        disabled={sending}
                        className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-xs text-white"
                        aria-label="Remove audio"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ) : null}
                {recording ? (
                  <p className="px-3 pt-3 text-xs text-rose-600">Recording… tap the microphone to stop.</p>
                ) : null}
                <form
                  className="flex items-center gap-2 p-3"
                  onSubmit={onSend}
                >
                  <label
                    aria-label="Image"
                    className={`inline-flex shrink-0 items-center rounded-lg border px-2 py-2 text-xs md:px-3 ${
                      sending || videoChecking || audioChecking || recording
                        ? 'pointer-events-none opacity-40'
                        : 'cursor-pointer'
                    }`}
                  >
                    <ImageIcon className="h-4 w-4 text-slate-600 md:hidden" aria-hidden="true" />
                    <span className="hidden md:inline">Image</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      className="hidden"
                      disabled={sending || videoChecking || audioChecking || recording}
                      onChange={onImage}
                    />
                  </label>
                  <label
                    aria-label="Video"
                    className={`inline-flex shrink-0 items-center rounded-lg border px-2 py-2 text-xs md:px-3 ${
                      sending || videoChecking || audioChecking || recording
                        ? 'pointer-events-none opacity-40'
                        : 'cursor-pointer'
                    }`}
                  >
                    <Video className="h-4 w-4 text-slate-600 md:hidden" aria-hidden="true" />
                    <span className="hidden md:inline">Video</span>
                    <input
                      type="file"
                      accept="video/mp4"
                      className="hidden"
                      disabled={sending || videoChecking || audioChecking || recording}
                      onChange={onVideo}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={sending || videoChecking || audioChecking}
                    onClick={() => (recording ? stopRecording() : startRecording())}
                    className={`rounded-lg border px-2 py-2 disabled:opacity-40 ${
                      recording ? 'text-rose-600' : 'text-slate-600'
                    }`}
                    aria-label={recording ? 'Stop recording' : 'Record audio'}
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <div className="relative" ref={emojiRef}>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => setEmojiOpen((open) => !open)}
                      className="rounded-lg border px-2 py-2 text-slate-600 disabled:opacity-40"
                      aria-label="Insert emoji"
                    >
                      <Smile className="h-4 w-4" />
                    </button>
                    {emojiOpen ? (
                      <div className="absolute bottom-11 left-0 z-10 grid w-56 max-md:-left-16 grid-cols-8 gap-1 rounded-xl bg-white p-2 shadow-lg ring-1 ring-slate-200">
                        {EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className="rounded p-1 text-base hover:bg-slate-100"
                            onClick={() => insertEmoji(emoji)}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <input
                    ref={draftRef}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => onDraftChange(e.target.value)}
                    placeholder="Write a message…"
                  />
                  <button
                    type="submit"
                    disabled={
                      sending ||
                      videoChecking ||
                      audioChecking ||
                      recording ||
                      (!draft.trim() && !pendingImage && !pendingVideo && !pendingAudio)
                    }
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                  >
                    Send
                  </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export default ChatPage;
