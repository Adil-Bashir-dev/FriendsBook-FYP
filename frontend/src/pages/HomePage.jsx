import { useSelector } from 'react-redux';

function HomePage() {
  const { projectName, milestone, message } = useSelector((state) => state.app);

  return (
    <main className="min-h-screen flex items-center justify-center px-6 py-12">
      <section className="w-full max-w-2xl text-center">
        <p className="text-sm font-semibold tracking-[0.2em] uppercase text-slate-500 mb-4">
          Final Year Project
        </p>
        <h1 className="text-5xl sm:text-6xl font-bold tracking-tight text-slate-900 mb-4">
          {projectName}
        </h1>
        <p className="text-lg text-slate-600 mb-8">{message}</p>
        <div className="inline-flex flex-col sm:flex-row gap-3 sm:gap-6 items-center justify-center rounded-2xl bg-white/80 px-6 py-4 shadow-sm ring-1 ring-slate-200">
          <span className="text-sm font-medium text-slate-700">{milestone}</span>
          <span className="hidden sm:inline text-slate-300">|</span>
          <span className="text-sm text-slate-500">
            Auth and social features arrive in later milestones
          </span>
        </div>
      </section>
    </main>
  );
}

export default HomePage;
