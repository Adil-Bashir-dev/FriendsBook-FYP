import { useEffect, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import ProfileImage from '../../components/ProfileImage';
import { nameInitials } from '../../utils/nameInitials';
import {
  acceptIncomingCall,
  cancelOutgoingCall,
  declineIncomingCall,
  dismissCallNotice,
  endActiveCall,
  formatCallDuration,
  subscribeCall,
  toggleCallMute,
} from './callSession';

function CallAvatar({ user, live }) {
  const name = user?.fullName || 'User';
  return (
    <span className="relative mx-auto flex h-32 w-32 items-center justify-center">
      {live ? (
        <span className="absolute inset-0 animate-pulse rounded-full bg-sky-100" />
      ) : null}
      <span className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-3xl font-semibold text-slate-700 ring-4 ring-white shadow-md">
        <ProfileImage src={user?.profilePicture} className="h-full w-full object-cover">
          {nameInitials(name)}
        </ProfileImage>
      </span>
    </span>
  );
}

function CallButton({ label, className, children, ...props }) {
  return (
    <button type="button" className="flex flex-col items-center gap-1.5" {...props}>
      <span className={`flex h-14 w-14 items-center justify-center rounded-full ${className}`}>
        {children}
      </span>
      <span className="text-xs font-medium text-slate-500">{label}</span>
    </button>
  );
}

function CallOverlay() {
  const [call, setCall] = useState(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => subscribeCall(setCall), []);

  useEffect(() => {
    const active = call && call.phase !== 'idle';
    if (!active) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [call]);

  useEffect(() => {
    const audible =
      call?.phase === 'ringing' || (call?.phase === 'calling' && call?.peerOnline);
    if (!audible) return undefined;
    let stopped = false;
    let timer = 0;
    const ring = () => {
      if (stopped) return;
      try {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = 480;
        gain.gain.value = 0.045;
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.35);
        oscillator.onended = () => context.close();
      } catch {
        // Missing audio output should not block the call screen.
      }
      timer = window.setTimeout(ring, 1800);
    };
    ring();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [call?.phase, call?.peerOnline]);

  useEffect(() => {
    if (call?.phase !== 'connected' || !call.connectedAt) return undefined;
    const tick = () => setElapsed(Math.round((Date.now() - call.connectedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [call?.phase, call?.connectedAt]);

  if (!call || (call.phase === 'idle' && !call.notice)) return <audio id="fb-remote-audio" autoPlay className="hidden" />;

  if (call.phase === 'idle' && call.notice) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4">
        <div
          role="dialog"
          aria-modal="true"
          className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-xl"
        >
          <p className="text-sm font-medium text-slate-900">{call.notice}</p>
          <button
            type="button"
            className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            onClick={dismissCallNotice}
          >
            OK
          </button>
        </div>
      </div>
    );
  }

  const live = call.phase === 'ringing' || (call.phase === 'calling' && call.peerOnline);
  const status =
    call.phase === 'calling'
      ? call.peerOnline
        ? 'Ringing...'
        : 'Calling...'
      : call.phase === 'ringing'
        ? 'Incoming audio call'
        : call.phase === 'connected'
          ? call.peerMuted
            ? 'Connected · muted'
            : 'Connected'
          : call.endedLabel || call.error || 'Call ended';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md">
      <audio id="fb-remote-audio" autoPlay playsInline className="hidden" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Audio call"
        className="pointer-events-auto w-full max-w-sm rounded-3xl bg-white px-6 py-8 text-center shadow-2xl ring-1 ring-slate-200"
      >
        <CallAvatar user={call.peer} live={live || call.phase === 'connected'} />
        <p className="mt-4 text-xl font-semibold text-slate-900">{call.peer?.fullName || 'User'}</p>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-slate-500">
          <Phone className="h-4 w-4" />
          {status}
        </p>
        {call.phase === 'connected' ? (
          <p className="mt-2 text-lg font-medium tabular-nums text-slate-800">
            {formatCallDuration(elapsed)}
          </p>
        ) : null}
        {call.error ? <p className="mt-3 text-sm text-rose-600">{call.error}</p> : null}
        <div className="mt-8 flex items-center justify-center gap-6">
          {call.phase === 'ringing' ? (
            <>
              <CallButton
                label="Accept"
                className="bg-emerald-500 text-white"
                aria-label="Accept call"
                onClick={acceptIncomingCall}
              >
                <Phone className="h-6 w-6" />
              </CallButton>
              <CallButton
                label="Decline"
                className="bg-rose-600 text-white"
                aria-label="Decline call"
                onClick={declineIncomingCall}
              >
                <PhoneOff className="h-6 w-6" />
              </CallButton>
            </>
          ) : null}
          {call.phase === 'calling' ? (
            <CallButton
              label="Cancel"
              className="bg-rose-600 text-white"
              aria-label="Cancel call"
              onClick={cancelOutgoingCall}
            >
              <PhoneOff className="h-6 w-6" />
            </CallButton>
          ) : null}
          {call.phase === 'connected' ? (
            <>
              <CallButton
                label={call.muted ? 'Unmute' : 'Mute'}
                className={call.muted ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-800'}
                aria-label={call.muted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={call.muted}
                onClick={toggleCallMute}
              >
                {call.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </CallButton>
              <CallButton
                label="End"
                className="bg-rose-600 text-white"
                aria-label="End call"
                onClick={endActiveCall}
              >
                <PhoneOff className="h-6 w-6" />
              </CallButton>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default CallOverlay;
