import { Heart, Image as ImageIcon, MessageCircle, Sparkles } from 'lucide-react';

function Avatar({ initials, className, tone }) {
  return (
    <div
      className={`flex h-10 w-10 items-center justify-center rounded-full text-xs font-semibold text-white shadow-md ring-2 ring-white ${className}`}
      style={{ background: tone }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

function HeroVisual() {
  return (
    <div
      className="relative mx-auto h-[420px] w-full max-w-lg sm:h-[460px] lg:h-[520px]"
      aria-hidden="true"
    >
      <div className="absolute inset-0 rounded-[2rem] bg-gradient-to-br from-[#0b1b3a] via-[#1e3a8a] to-[#4c1d95] shadow-2xl shadow-indigo-900/30" />
      <div className="absolute inset-[1px] overflow-hidden rounded-[2rem] bg-[radial-gradient(circle_at_20%_20%,rgba(96,165,250,0.28),transparent_45%),radial-gradient(circle_at_80%_30%,rgba(167,139,250,0.25),transparent_40%),linear-gradient(160deg,#0b1b3a_0%,#172554_55%,#312e81_100%)]">
        <svg
          className="absolute inset-0 h-full w-full opacity-40"
          viewBox="0 0 400 500"
          fill="none"
        >
          <path
            d="M80 140C140 110 180 180 240 150C300 120 330 190 360 170"
            stroke="url(#fbLine)"
            strokeWidth="1.5"
            strokeDasharray="4 6"
          />
          <path
            d="M60 280C120 250 170 320 240 290C300 260 340 320 380 300"
            stroke="url(#fbLine)"
            strokeWidth="1.5"
            strokeDasharray="4 6"
          />
          <defs>
            <linearGradient id="fbLine" x1="0" y1="0" x2="400" y2="0">
              <stop stopColor="#93c5fd" stopOpacity="0.1" />
              <stop offset="0.5" stopColor="#c4b5fd" stopOpacity="0.8" />
              <stop offset="1" stopColor="#93c5fd" stopOpacity="0.1" />
            </linearGradient>
          </defs>
        </svg>

        <div className="fb-float absolute left-6 top-8 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <Avatar initials="A" tone="#3b82f6" />
            <div>
              <p className="text-sm font-semibold text-white">Ayaan</p>
              <p className="text-xs text-blue-100/80">Shared a moment</p>
            </div>
          </div>
        </div>

        <div className="fb-float-delay absolute right-5 top-20 w-44 rounded-2xl border border-white/15 bg-white/95 p-3 shadow-xl">
          <div className="mb-2 flex items-center gap-2">
            <Avatar initials="M" tone="#6366f1" className="h-8 w-8 text-[10px]" />
            <div>
              <p className="text-xs font-semibold text-slate-900">Maya</p>
              <p className="text-[10px] text-slate-500">Just now</p>
            </div>
          </div>
          <div className="mb-2 h-16 rounded-xl bg-gradient-to-br from-sky-100 to-indigo-100" />
          <div className="flex items-center gap-3 text-slate-500">
            <span className="inline-flex items-center gap-1 text-[11px]">
              <Heart className="h-3.5 w-3.5 text-rose-500" /> Like
            </span>
            <span className="inline-flex items-center gap-1 text-[11px]">
              <MessageCircle className="h-3.5 w-3.5 text-blue-500" /> Reply
            </span>
          </div>
        </div>

        <div className="fb-float absolute bottom-28 left-5 w-48 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-md">
          <div className="mb-2 flex -space-x-2">
            <Avatar initials="S" tone="#0ea5e9" className="h-8 w-8 text-[10px]" />
            <Avatar initials="L" tone="#8b5cf6" className="h-8 w-8 text-[10px]" />
            <Avatar initials="R" tone="#2563eb" className="h-8 w-8 text-[10px]" />
          </div>
          <p className="text-xs font-medium text-white">Evening plans?</p>
          <p className="mt-1 text-[11px] text-blue-100/80">
            3 friends are chatting
          </p>
        </div>

        <div className="fb-float-delay absolute bottom-16 right-6 w-52 rounded-2xl border border-white/20 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center gap-2 text-indigo-600">
            <Sparkles className="h-4 w-4" />
            <p className="text-xs font-semibold">New notification</p>
          </div>
          <p className="text-sm font-medium text-slate-900">
            You have a new friend request
          </p>
          <p className="mt-1 text-xs text-slate-500">From someone you may know</p>
        </div>

        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-[10%] gap-3">
          {['AM', 'JK', 'NS'].map((initials, index) => (
            <div
              key={initials}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-white/20 to-white/5 text-sm font-semibold text-white ring-2 ring-white/30 backdrop-blur-sm"
              style={{ transform: `translateY(${index === 1 ? -10 : 8}px)` }}
            >
              {initials}
            </div>
          ))}
        </div>

        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-blue-50 backdrop-blur-md">
          <ImageIcon className="h-3.5 w-3.5" />
          Moments from today
        </div>
      </div>
    </div>
  );
}

export default HeroVisual;
