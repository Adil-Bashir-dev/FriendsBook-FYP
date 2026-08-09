import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

function HomePage() {
  const { projectName } = useSelector((state) => state.app);
  const { accessToken, user } = useSelector((state) => state.auth);

  return (
    <main className="min-h-screen flex items-center justify-center px-6 py-12">
      <section className="w-full max-w-2xl text-center">
        <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
          Final Year Project
        </p>
        <h1 className="mb-4 text-5xl font-bold tracking-tight text-slate-900 sm:text-6xl">
          {projectName}
        </h1>
        <p className="mb-8 text-lg text-slate-600">
          Unified social networking foundation with secure authentication.
        </p>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          {accessToken ? (
            <>
              <Link
                to="/app"
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white"
              >
                Continue as {user?.fullName || 'user'}
              </Link>
              <Link
                to="/login"
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700"
              >
                Switch account
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/register"
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white"
              >
                Get started
              </Link>
              <Link
                to="/login"
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700"
              >
                Login
              </Link>
            </>
          )}
        </div>

        <p className="mt-8 text-sm text-slate-500">Milestone M1 — Authentication</p>
      </section>
    </main>
  );
}

export default HomePage;
