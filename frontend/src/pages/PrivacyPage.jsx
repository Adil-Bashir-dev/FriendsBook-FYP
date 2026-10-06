import { Link } from 'react-router-dom';
import '../components/landing/landing.css';
import ThemeToggle from '../components/theme/ThemeToggle';

function PrivacyPage() {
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
        <h1 className="mt-6 text-3xl font-bold text-[var(--fb-navy)]">
          Privacy
        </h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-600 sm:text-base">
          <p>
            FriendsBook is built to help you connect with people you trust. We
            take care to protect your account details and the personal
            information you choose to share on the platform.
          </p>
          <p>
            When you create an account, we use your information to provide core
            features such as signing in, connecting with friends, sharing
            moments, and communicating securely.
          </p>
          <p>
            You control what you share with others. We encourage you to use
            strong passwords, keep your login details private, and only connect
            with people you know.
          </p>
          <p>
            If you have questions about privacy on FriendsBook, please contact
            support through the channels provided in your account experience.
          </p>
        </div>
      </main>
    </div>
  );
}

export default PrivacyPage;
