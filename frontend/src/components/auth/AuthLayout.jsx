import { Link } from 'react-router-dom';

function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-2xl bg-white/90 p-8 shadow-sm ring-1 ring-slate-200">
        <div className="mb-6 text-center">
          <Link
            to="/"
            className="text-sm font-semibold tracking-[0.18em] uppercase text-slate-500"
          >
            FriendsBook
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
