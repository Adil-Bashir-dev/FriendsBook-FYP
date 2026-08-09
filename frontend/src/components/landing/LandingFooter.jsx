import { UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';

function LandingFooter() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="fb-brand inline-flex items-center gap-2 text-lg font-bold text-[var(--fb-navy)]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
              <UsersRound className="h-4 w-4" aria-hidden="true" />
            </span>
            FriendsBook
          </div>
          <p className="mt-2 text-sm text-slate-500">Connect. Share. Belong.</p>
        </div>

        <nav
          className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-slate-600"
          aria-label="Footer"
        >
          <a href="#home" className="hover:text-[var(--fb-navy)]">
            Home
          </a>
          <a href="#features" className="hover:text-[var(--fb-navy)]">
            Features
          </a>
          <a href="#about" className="hover:text-[var(--fb-navy)]">
            About
          </a>
          <Link to="/privacy" className="hover:text-[var(--fb-navy)]">
            Privacy
          </Link>
          <Link to="/terms" className="hover:text-[var(--fb-navy)]">
            Terms
          </Link>
        </nav>
      </div>

      <div className="mx-auto mt-8 max-w-6xl border-t border-slate-200/70 pt-5">
        <p className="text-sm text-slate-500">
          © 2026 FriendsBook. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export default LandingFooter;
