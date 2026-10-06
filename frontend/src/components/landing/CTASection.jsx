import { Link } from 'react-router-dom';

function CTASection({ isAuthenticated }) {
  return (
    <section className="px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#12081f] via-[#6d28d9] to-[#0891b2] px-6 py-12 text-center shadow-2xl shadow-indigo-900/20 sm:px-10 sm:py-14">
        <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Start connecting today.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-base text-blue-100/90 sm:text-lg">
          Create your FriendsBook account and discover a better way to stay
          connected.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {isAuthenticated ? (
            <Link
              to="/app"
              className="inline-flex rounded-full bg-white px-5 py-3 text-sm font-semibold text-[var(--fb-navy)] shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"
            >
              Open FriendsBook
            </Link>
          ) : (
            <>
              <Link
                to="/register"
                className="inline-flex rounded-full bg-white px-5 py-3 text-sm font-semibold text-[var(--fb-navy)] shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"
              >
                Get Started
              </Link>
              <Link
                to="/login"
                className="inline-flex rounded-full border border-white/35 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/15"
              >
                Login
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export default CTASection;
