import { Heart, MessageSquareText, Smile } from 'lucide-react';

function CommunitySection() {
  return (
    <section className="relative px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="fb-orb fb-orb-c" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-[var(--fb-navy)] sm:text-4xl">
            Your people. Your moments. Your community.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            FriendsBook brings conversations, friendships, posts, reactions,
            stories, and meaningful interactions together in one place — so
            staying close feels natural.
          </p>
        </div>

        <div
          className="relative min-h-[340px] rounded-[2rem] border border-slate-200/70 bg-white/70 p-4 shadow-[var(--fb-shadow)] backdrop-blur-md sm:min-h-[380px] sm:p-6"
          aria-hidden="true"
        >
          <div className="absolute left-6 top-6 flex gap-2">
            {['You', 'Alex', 'Nora'].map((label, index) => (
              <div key={label} className="text-center">
                <div
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-indigo-200"
                  style={{
                    background: ['#7c3aed', '#d946ef', '#0891b2'][index],
                  }}
                >
                  {label.slice(0, 1)}
                </div>
                <p className="mt-1 text-[10px] text-slate-500">{label}</p>
              </div>
            ))}
          </div>

          <div className="fb-float absolute right-5 top-8 w-44 rounded-2xl border border-slate-200 bg-white p-3 shadow-md">
            <div className="mb-2 flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-500" />
              <div>
                <p className="text-xs font-semibold text-slate-900">Jamie</p>
                <p className="text-[10px] text-slate-500">2h ago</p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Golden hour walks hit different with friends.
            </p>
            <div className="mt-2 flex items-center gap-3 text-slate-500">
              <Heart className="h-3.5 w-3.5 text-rose-500" />
              <Smile className="h-3.5 w-3.5 text-amber-500" />
              <MessageSquareText className="h-3.5 w-3.5 text-blue-500" />
            </div>
          </div>

          <div className="fb-float-delay absolute bottom-8 left-5 w-52 rounded-2xl border border-slate-200 bg-[var(--fb-accent)] p-3 text-white shadow-lg">
            <p className="text-[10px] uppercase tracking-wide text-blue-200">
              Chat
            </p>
            <p className="mt-1 text-sm font-medium">Are we still on for later?</p>
            <p className="mt-2 text-xs text-blue-100/80">Seen · Reply anytime</p>
          </div>

          <div className="absolute bottom-10 right-6 w-40 rounded-2xl border border-indigo-100 bg-indigo-50/90 p-3 shadow-sm">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
              Notification
            </p>
            <p className="mt-1 text-xs font-medium text-slate-800">
              Someone reacted to your post
            </p>
          </div>

          <svg
            className="pointer-events-none absolute inset-0 h-full w-full opacity-50"
            viewBox="0 0 500 380"
            fill="none"
          >
            <path
              d="M90 90C160 120 210 70 280 110C340 145 380 100 430 140"
              stroke="#c4b5fd"
              strokeWidth="1.25"
              strokeDasharray="5 7"
            />
            <path
              d="M70 250C140 210 200 280 290 240C350 210 390 260 450 230"
              stroke="#67e8f9"
              strokeWidth="1.25"
              strokeDasharray="5 7"
            />
          </svg>
        </div>
      </div>
    </section>
  );
}

export default CommunitySection;
