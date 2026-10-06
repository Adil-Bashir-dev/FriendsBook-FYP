import { Link } from 'react-router-dom';
import ThemeToggle from '../theme/ThemeToggle';

function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="auth-scene flex min-h-screen items-center justify-center px-4 py-10">
      <div className="auth-scene-bg" aria-hidden="true" />
      <div className="auth-scene-tint" aria-hidden="true" />
      <section className="relative z-10 w-full max-w-md rounded-2xl bg-white/90 p-8 shadow-sm ring-1 ring-slate-200">
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <div className="mb-6 text-center">
          <Link to="/" className="inline-flex items-center" aria-label="FriendsBook">
            <img
              src="/friendsbook-logo-light.png"
              alt="FriendsBook"
              className="fb-logo fb-logo-light mx-auto h-20 w-auto sm:h-24"
            />
            <img
              src="/friendsbook-logo-dark.png?v=2"
              alt=""
              className="fb-logo fb-logo-dark mx-auto h-20 w-auto sm:h-24"
            />
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle ? (
            <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
          ) : null}
        </div>
        {children}
      </section>
    </main>
  );
}

export default AuthLayout;
