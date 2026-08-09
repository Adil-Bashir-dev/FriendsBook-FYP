import { Link } from 'react-router-dom';
import HeroVisual from './HeroVisual';

function HeroSection({ isAuthenticated, userName }) {
  return (
    <section
      id="home"
      className="relative overflow-hidden px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-14 lg:px-8 lg:pb-24"
    >
      <div className="fb-orb fb-orb-a" />
      <div className="fb-orb fb-orb-b" />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
        <div className="fb-hero-enter max-w-xl">
          <p className="fb-brand mb-4 text-sm font-semibold uppercase tracking-[0.22em] text-slate-500">
            FriendsBook
          </p>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight text-[var(--fb-navy)] sm:text-5xl lg:text-6xl">
            <span className="fb-gradient-text">Connect. Share. Belong.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
            A simple and secure way to connect with friends, share moments, and
            build meaningful connections.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            {isAuthenticated ? (
              <>
                <Link to="/app" className="fb-btn-primary">
                  Continue as {userName || 'you'}
                </Link>
                <Link to="/login" className="fb-btn-secondary">
                  Switch account
                </Link>
              </>
            ) : (
              <>
                <Link to="/register" className="fb-btn-primary">
                  Get Started
                </Link>
                <Link to="/login" className="fb-btn-secondary">
                  Login
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="fb-hero-enter-delay hidden sm:block">
          <HeroVisual />
        </div>

        <div className="fb-hero-enter-delay sm:hidden">
          <div className="rounded-[1.5rem] border border-slate-200/80 bg-white/70 p-4 shadow-lg backdrop-blur">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {['A', 'M', 'S'].map((letter, i) => (
                  <div
                    key={letter}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-white"
                    style={{
                      background: ['#2563eb', '#6366f1', '#7c3aed'][i],
                    }}
                  >
                    {letter}
                  </div>
                ))}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Your circle, closer
                </p>
                <p className="text-xs text-slate-500">
                  Friends, moments, and conversations in one place
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
