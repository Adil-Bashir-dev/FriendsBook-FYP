function AboutSection() {
  return (
    <section id="about" className="px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="rounded-[2rem] border border-slate-200/80 bg-gradient-to-br from-white via-white to-indigo-50/70 px-6 py-10 shadow-sm sm:px-10 sm:py-14">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-[var(--fb-navy)] sm:text-4xl">
              Built for meaningful connections
            </h2>
            <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
              FriendsBook is a place to stay connected with the people who
              matter, share everyday moments, discover conversations, and build
              meaningful friendships. It is designed to feel personal, secure,
              and easy — so your social life stays focused on real connection.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AboutSection;
