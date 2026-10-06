import { getAppSocket } from '../../services/socket';

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const listeners = new Set();
let state = idleState();
let pc = null;
let localStream = null;
let remoteStream = null;
let pendingSignals = [];
let iceQueue = [];
let ending = false;

function idleState() {
  return {
    phase: 'idle',
    role: null,
    callId: null,
    conversationId: null,
    peer: null,
    muted: false,
    peerMuted: false,
    peerOnline: false,
    connectedAt: null,
    notice: '',
    error: '',
    endedLabel: '',
  };
}

function emitState() {
  const snapshot = getCallState();
  listeners.forEach((listener) => listener(snapshot));
}

export function getCallState() {
  return { ...state };
}

export function syncCallPeer(user) {
  if (!user?.id || state.peer?.id !== user.id) return;
  setState({
    peer: {
      ...state.peer,
      fullName: user.fullName,
      profilePicture: user.profilePicture ?? null,
    },
  });
}

export function getCallPhase() {
  return state.phase;
}

export function subscribeCall(listener) {
  listeners.add(listener);
  listener(getCallState());
  return () => listeners.delete(listener);
}

function setState(patch) {
  state = { ...state, ...patch };
  emitState();
}

function socket() {
  return getAppSocket();
}

export function dismissCallNotice() {
  setState({ notice: '' });
}

export function requestOutgoingCall({ conversationId, recipient }) {
  if (!navigator.onLine) {
    setState({ notice: 'Please connect to the internet first.' });
    return;
  }
  if (state.phase !== 'idle') return;
  const current = socket();
  if (!current?.connected) {
    setState({ notice: 'Chat is currently unavailable. Please try again later.' });
    return;
  }
  setState({
    phase: 'calling',
    role: 'caller',
    conversationId,
    peer: recipient,
    error: '',
    endedLabel: '',
  });
  bindOffline();
  current.timeout(8000).emit(
    'call:invite',
    { conversationId, recipientId: recipient?.id },
    (err, response) => {
      if (err || !response?.ok) {
        if (state.phase === 'calling') {
          cleanupMedia();
          setState({
            ...idleState(),
            notice: response?.error || 'Unable to start the call.',
          });
        }
        return;
      }
      if (state.phase !== 'calling') {
        current.emit('call:cancel', { callId: response.callId });
        return;
      }
      rememberCall(response.callId);
      setState({
        callId: response.callId,
        peer: response.peer || recipient,
        conversationId: response.conversationId || conversationId,
        peerOnline: !!response.calleeOnline,
      });
    },
  );
}

export function handleIncomingCall(payload) {
  if (!payload?.callId) return;
  if (state.phase !== 'idle') {
    socket()?.emit('call:decline', { callId: payload.callId });
    return;
  }
  rememberCall(payload.callId);
  setState({
    phase: 'ringing',
    role: 'callee',
    callId: payload.callId,
    conversationId: payload.conversationId,
    peer: payload.peer,
    error: '',
  });
  bindOffline();
}

export function handleCallAccepted(payload) {
  if (!payload?.callId || payload.callId !== state.callId) return;
  if (state.phase !== 'calling' && state.phase !== 'ringing') return;
  setState({ phase: 'connected', connectedAt: Date.now(), error: '' });
  if (state.role === 'caller') void beginCallerMedia();
}

export function handleCallEnded(payload) {
  if (!payload?.callId || (state.callId && payload.callId !== state.callId)) return;
  if (state.phase === 'idle' || state.phase === 'ended') return;
  const label = endedLabel(payload.outcome, state.role);
  cleanupMedia();
  forgetCall();
  playEndBeep();
  setState({
    phase: 'ended',
    endedLabel: label,
    error: payload.outcome === 'disconnected' ? 'The connection was lost.' : '',
  });
  window.setTimeout(() => {
    if (state.phase === 'ended' && state.callId === payload.callId) reset('');
  }, 1600);
}

export function handleCallSignal(payload) {
  if (!payload?.callId || payload.callId !== state.callId) return;
  pendingSignals.push(payload.data);
  void drainSignals();
}

export function handleCallMute(payload) {
  if (!payload?.callId || payload.callId !== state.callId) return;
  setState({ peerMuted: !!payload.muted });
}

export async function acceptIncomingCall() {
  if (state.phase !== 'ringing' || !state.callId) return;
  if (!navigator.onLine) {
    setState({ notice: 'Please connect to the internet first.' });
    return;
  }
  try {
    await ensureMic();
  } catch {
    declineIncomingCall();
    setState({ notice: 'Microphone permission is needed for audio calls.' });
    return;
  }
  const response = await emitAck('call:accept', { callId: state.callId });
  if (!response?.ok) {
    if (state.phase === 'ringing') {
      setState({ error: response?.error || 'Unable to accept the call.' });
    }
    return;
  }
  if (state.phase !== 'ringing' && state.phase !== 'connected') return;
  setState({ phase: 'connected', connectedAt: state.connectedAt || Date.now() });
  await ensurePeer();
  await drainSignals();
}

export function declineIncomingCall() {
  const callId = state.callId;
  cleanupMedia();
  if (callId) socket()?.emit('call:decline', { callId });
  playEndBeep();
  reset('');
}

export function cancelOutgoingCall() {
  const callId = state.callId;
  cleanupMedia();
  if (callId) socket()?.emit('call:cancel', { callId });
  playEndBeep();
  reset('');
}

export function endActiveCall() {
  if (ending) return;
  ending = true;
  const callId = state.callId;
  cleanupMedia();
  if (callId) socket()?.emit('call:end', { callId });
  playEndBeep();
  reset('');
  ending = false;
}

export function toggleCallMute() {
  if (!localStream) return;
  const muted = !state.muted;
  localStream.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
  setState({ muted });
  if (state.callId) socket()?.emit('call:mute', { callId: state.callId, muted });
}

function emitAck(event, body) {
  return new Promise((resolve) => {
    const current = socket();
    if (!current?.connected) {
      resolve({ ok: false, error: 'Chat is currently unavailable. Please try again later.' });
      return;
    }
    current.timeout(8000).emit(event, body, (err, response) => {
      if (err) resolve({ ok: false, error: 'Chat is currently unavailable. Please try again later.' });
      else resolve(response);
    });
  });
}

async function beginCallerMedia() {
  try {
    await ensureMic();
  } catch {
    endActiveCall();
    setState({ notice: 'Microphone permission is needed for audio calls.' });
    return;
  }
  const peer = await ensurePeer();
  let offer;
  try {
    offer = await peer.createOffer({
      offerToReceiveAudio: true,
      voiceActivityDetection: false,
    });
  } catch {
    offer = await peer.createOffer();
  }
  await peer.setLocalDescription(offer);
  socket()?.emit('call:signal', {
    callId: state.callId,
    data: { description: peer.localDescription },
  });
}

async function ensureMic() {
  if (localStream) return localStream;
  const processed = {
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
    channelCount: { ideal: 1 },
  };
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: processed,
      video: false,
    });
  } catch (error) {
    const denied = error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError';
    if (denied) throw error;
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }
  const track = localStream.getAudioTracks()[0];
  if (track && 'contentHint' in track) track.contentHint = 'speech';
  if (track?.applyConstraints) {
    try {
      await track.applyConstraints({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    } catch {
      // This browser does not support one of the processing constraints.
    }
  }
  return localStream;
}

async function ensurePeer() {
  if (pc) return pc;
  pc = new RTCPeerConnection(ICE);
  localStream?.getTracks().forEach((track) => pc.addTrack(track, localStream));
  pc.onicecandidate = (event) => {
    if (!event.candidate || !state.callId) return;
    socket()?.emit('call:signal', {
      callId: state.callId,
      data: { candidate: event.candidate },
    });
  };
  pc.ontrack = (event) => {
    if (event.track?.kind !== 'audio') return;
    const incoming = event.streams?.[0];
    if (incoming) {
      remoteStream = incoming;
    } else {
      if (!remoteStream) remoteStream = new MediaStream();
      const already = remoteStream.getTracks().some((track) => track.id === event.track.id);
      if (!already) remoteStream.addTrack(event.track);
    }
    const audio = document.getElementById('fb-remote-audio');
    if (!audio || !remoteStream) return;
    if (audio.srcObject !== remoteStream) audio.srcObject = remoteStream;
    if (audio.paused) audio.play().catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === 'failed') {
      const callId = state.callId;
      socket()?.emit('call:end', { callId });
      handleCallEnded({ callId, outcome: 'disconnected' });
      return;
    }
    if (pc.connectionState === 'disconnected') {
      const callId = state.callId;
      window.setTimeout(() => {
        if (!pc || state.callId !== callId || state.phase !== 'connected') return;
        if (pc.connectionState === 'connected') return;
        socket()?.emit('call:end', { callId });
        handleCallEnded({ callId, outcome: 'disconnected' });
      }, 4000);
    }
  };
  return pc;
}

async function drainSignals() {
  if (!pc) return;
  const queued = pendingSignals.splice(0, pendingSignals.length);
  for (const data of queued) {
    if (!data || !pc) continue;
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      await flushIce();
      if (data.description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket()?.emit('call:signal', {
          callId: state.callId,
          data: { description: pc.localDescription },
        });
      }
    } else if (data.candidate) {
      if (!pc.remoteDescription) iceQueue.push(data.candidate);
      else {
        try {
          await pc.addIceCandidate(data.candidate);
        } catch {
          // A late candidate can arrive after the call has already moved on.
        }
      }
    }
  }
}

async function flushIce() {
  while (iceQueue.length && pc?.remoteDescription) {
    const candidate = iceQueue.shift();
    try {
      await pc.addIceCandidate(candidate);
    } catch {
      // Ignore candidates that no longer match the connection.
    }
  }
}

function cleanupMedia() {
  pendingSignals = [];
  iceQueue = [];
  remoteStream = null;
  localStream?.getTracks().forEach((track) => track.stop());
  localStream = null;
  if (pc) {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
    pc = null;
  }
  const audio = document.getElementById('fb-remote-audio');
  if (audio) audio.srcObject = null;
  window.removeEventListener('offline', onOffline);
}

function rememberCall(callId) {
  if (!callId) return;
  try {
    sessionStorage.setItem('fb-active-call', callId);
  } catch {
    // Private browsing can block storage. The server timeout still ends the call.
  }
}

function forgetCall() {
  try {
    sessionStorage.removeItem('fb-active-call');
  } catch {
    // Ignore storage failures.
  }
}

export function reconcileCallAfterConnect(currentSocket) {
  let stored = null;
  try {
    stored = sessionStorage.getItem('fb-active-call');
  } catch {
    stored = null;
  }
  if (!stored) return;
  if (state.callId === stored && state.phase !== 'idle' && state.phase !== 'ended') return;
  forgetCall();
  currentSocket?.emit('call:abandon', { callId: stored });
}

export function leaveCallBeforeLogout() {
  if (state.phase === 'calling') cancelOutgoingCall();
  else if (state.phase === 'ringing') declineIncomingCall();
  else if (state.phase === 'connected') endActiveCall();
  else forgetCall();
}

function reset(notice) {
  cleanupMedia();
  forgetCall();
  state = { ...idleState(), notice: notice || '' };
  emitState();
}

function onOffline() {
  if (state.phase === 'idle' || state.phase === 'ended') return;
  if (state.phase === 'calling') cancelOutgoingCall();
  else if (state.phase === 'ringing') declineIncomingCall();
  else endActiveCall();
  setState({ notice: 'Please connect to the internet first.' });
}

function bindOffline() {
  window.removeEventListener('offline', onOffline);
  window.addEventListener('offline', onOffline);
}

function playEndBeep() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 440;
    gain.gain.setValueAtTime(0.06, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.28);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.28);
    oscillator.onended = () => context.close();
  } catch {
    // A missing audio device should not block the call from ending.
  }
}

export function formatCallDuration(totalSeconds) {
  const whole = Math.max(0, Math.round(totalSeconds || 0));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatCallLog(log, userId) {
  if (!log) return 'Audio call';
  if (log.outcome === 'completed' || log.outcome === 'disconnected') {
    return `Audio call • ${formatCallDuration(log.durationSeconds)}`;
  }
  if (log.outcome === 'declined') return 'Audio call declined';
  if (log.outcome === 'cancelled') {
    return log.callerId === userId ? 'Audio call cancelled' : 'Missed audio call';
  }
  if (log.outcome === 'no-answer') {
    return log.callerId === userId ? 'No answer' : 'Missed audio call';
  }
  return 'Audio call';
}

function endedLabel(outcome, role) {
  if (outcome === 'declined') return 'Audio call declined';
  if (outcome === 'cancelled') return role === 'caller' ? 'Audio call cancelled' : 'Missed audio call';
  if (outcome === 'no-answer') return role === 'caller' ? 'No answer' : 'Missed audio call';
  if (outcome === 'completed' || outcome === 'disconnected') return 'Call ended';
  return 'Call ended';
}
