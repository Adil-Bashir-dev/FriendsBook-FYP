import { LockKeyhole, Share2, UserPlus, Wifi } from 'lucide-react';

const features = [
  {
    title: 'Connect With Friends',
    description:
      'Find people, send friend requests, and build your network.',
    icon: UserPlus,
    accent: 'from-blue-500/15 to-indigo-500/10',
    iconTone: 'text-blue-600 bg-blue-50',
  },
  {
    title: 'Share Your Moments',
    description:
      'Share posts, photos, thoughts, and experiences with your friends.',
    icon: Share2,
    accent: 'from-indigo-500/15 to-violet-500/10',
    iconTone: 'text-indigo-600 bg-indigo-50',
  },
  {
    title: 'Private & Secure',
    description: 'Keep your account and personal information protected.',
    icon: LockKeyhole,
    accent: 'from-sky-500/15 to-blue-500/10',
    iconTone: 'text-sky-700 bg-sky-50',
  },
  {
    title: 'Stay Connected',
    description:
      'Interact with friends and keep up with what matters to you.',
    icon: Wifi,
    accent: 'from-violet-500/15 to-fuchsia-500/10',
    iconTone: 'text-violet-600 bg-violet-50',
  },
];

function FeatureSection() {
  return (
    <section id="features" className="relative px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-[var(--fb-navy)] sm:text-4xl">
            Everything you need to stay connected
          </h2>
          <p className="mt-3 text-base text-slate-600 sm:text-lg">
            Simple tools for friendship, sharing, and everyday connection —
            designed to feel calm and personal.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className={`fb-feature-card rounded-3xl border border-slate-200/80 bg-gradient-to-br ${feature.accent} p-5 shadow-sm backdrop-blur-sm`}
              >
                <div
                  className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl ${feature.iconTone}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold text-[var(--fb-navy)]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default FeatureSection;
