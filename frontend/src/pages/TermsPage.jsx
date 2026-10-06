import { Link } from 'react-router-dom';
import '../components/landing/landing.css';
import ThemeToggle from '../components/theme/ThemeToggle';

function TermsPage() {
  return (
    <div className="fb-landing min-h-screen">
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="fb-brand text-sm font-semibold text-[var(--fb-navy)]"
          >
            ← FriendsBook
          </Link>
          <ThemeToggle />
        </div>
        <h1 className="mt-6 text-3xl font-bold text-[var(--fb-navy)]">Terms</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-600 sm:text-base">
          <p>
            By using FriendsBook, you agree to use the platform respectfully and
            responsibly. FriendsBook is intended for genuine social connection —
            sharing moments, staying in touch, and building friendships.
          </p>
          <p>
            You are responsible for the content you post and the way you
            interact with others. Do not share harmful, abusive, or unlawful
            material, and do not attempt to access accounts that are not yours.
          </p>
          <p>
            Features that help keep the community safer may review content
            before it becomes visible. We may remove content or restrict access
            when necessary to protect users and the integrity of the service.
          </p>
          <p>
            Continuing to use FriendsBook means you accept these terms and any
            updates published here.
          </p>
        </div>
      </main>
    </div>
  );
}

export default TermsPage;
