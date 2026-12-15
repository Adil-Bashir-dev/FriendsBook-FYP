import {
  ArrowLeft,
  Ban,
  Baby,
  Bomb,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clapperboard,
  Clock,
  Droplets,
  EyeOff,
  Film,
  HandHeart,
  HeartCrack,
  Image as ImageIcon,
  Lock,
  MailQuestion,
  MessageCircle,
  MessageSquareWarning,
  Scale,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Type,
  UserCheck,
  UserX,
  UsersRound,
} from 'lucide-react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import '../components/landing/landing.css';
import AppShell from '../components/layout/AppShell';
import ThemeToggle from '../components/theme/ThemeToggle';

/*
 * This page describes what the backend already enforces. Keep it in step with:
 * moderation-enforcement.service.ts (categories and suspensions), moderation.service.ts
 * (outcomes) and content.constants.ts (limits).
 */

const TONES = {
  accent: 'bg-violet-50 text-violet-600',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-rose-50 text-rose-700',
  info: 'bg-sky-50 text-sky-700',
};

const ELIGIBLE = [
  {
    Icon: HandHeart,
    title: 'Everyday life',
    text: 'Your moments, opinions, hobbies, news and celebrations, as long as they avoid the prohibited topics below.',
  },
  {
    Icon: ImageIcon,
    title: 'Photos and videos',
    text: 'Pictures and clips without nudity, violence, gore or self-harm.',
  },
  {
    Icon: MessageCircle,
    title: 'Respectful discussion',
    text: 'Disagreement is fine. Abuse, threats and attacks on people are not.',
  },
];

const PROHIBITED = [
  {
    Icon: UsersRound,
    title: 'Hate speech',
    text: 'Attacking or demeaning people because of who they are.',
    severe: 'Hateful threats or calls for violence against a group',
  },
  {
    Icon: MessageSquareWarning,
    title: 'Harassment and bullying',
    text: 'Abusive or bullying language directed at other people.',
    severe: 'Threats, or encouraging harm against someone',
  },
  {
    Icon: Swords,
    title: 'Violence and threats',
    text: 'Content that depicts, threatens or encourages violence.',
    severe: 'Violent content and threats of violence',
  },
  {
    Icon: Droplets,
    title: 'Graphic violence',
    text: 'Graphic or disturbing images of violence or injury.',
  },
  {
    Icon: EyeOff,
    title: 'Sexual content and nudity',
    text: 'Sexually explicit material or nudity.',
  },
  {
    Icon: Baby,
    title: 'Sexual exploitation of minors',
    text: 'Any sexual content involving minors. This is strictly prohibited.',
    severe: 'All content in this category',
  },
  {
    Icon: HeartCrack,
    title: 'Self-harm',
    text: 'Content that depicts, promotes or expresses intent to self-harm.',
    severe: 'Encouraging self-harm or giving instructions for it',
  },
  {
    Icon: Bomb,
    title: 'Dangerous or illegal activity',
    text: 'Promoting illegal activity or explaining how to carry it out.',
    severe: 'Violent or dangerous illegal activity',
  },
];

const STEPS = [
  {
    Icon: ScanSearch,
    title: 'You share',
    text: 'Before anyone else can see it, an automated AI check looks at your text, your pictures and still frames taken from across your video.',
  },
  {
    Icon: Scale,
    title: 'We compare',
    text: 'The check looks for every prohibited category on this page. One rule break in any picture, frame or caption affects the whole upload.',
  },
  {
    Icon: ShieldCheck,
    title: 'We decide',
    text: 'Your upload gets one of the results below, usually within moments. Videos and several pictures take longer.',
  },
];

const OUTCOMES = [
  {
    Icon: CircleCheck,
    tone: 'success',
    title: 'Approved',
    text: 'No problem was found. Your content is published straight away.',
  },
  {
    Icon: CircleDashed,
    tone: 'info',
    title: 'Under review',
    text: 'The check could not be completed. Your post or story stays hidden and is checked again automatically. Nothing is published without passing.',
  },
  {
    Icon: ShieldAlert,
    tone: 'warning',
    title: 'Flagged, but unclear',
    text: 'The check was not confident your content is safe. It is not published, but your account is not penalised. You can change it and try again.',
  },
  {
    Icon: CircleX,
    tone: 'danger',
    title: 'Rejected',
    text: 'Your content clearly breaks a rule. It is not published, its media is removed from public access, and we email you the reason.',
  },
  {
    Icon: UserX,
    tone: 'danger',
    title: 'Account suspended',
    text: 'For the most serious violations, marked “Can suspend your account” above, you are signed out and cannot log in while suspended. This can happen on a first violation. Your friends, messages and other data are not deleted.',
  },
];

const FORMATS = [
  {
    Icon: Type,
    title: 'Text posts',
    limits: ['Up to 2,000 characters'],
    text: 'The full text is checked before it is published.',
  },
  {
    Icon: ImageIcon,
    title: 'Image posts',
    limits: ['Up to 10 images', 'JPG, PNG or GIF', '5 MB each'],
    text: 'Every image is checked, along with your caption. If one image breaks the rules, the whole post is rejected.',
  },
  {
    Icon: Film,
    title: 'Video posts',
    limits: ['1 video', 'MP4', 'Up to 30 seconds', '10 MB'],
    text: 'Still frames from across the video are checked, along with your caption. Images and video cannot be mixed in one post.',
  },
  {
    Icon: Clapperboard,
    title: 'Reels',
    limits: ['1 video', 'MP4', 'Up to 60 seconds', '50 MB'],
    text: 'The caption is checked first, then frames from the video. If the caption cannot be checked, the reel is not accepted and you need to try again.',
  },
  {
    Icon: Clock,
    title: 'Stories',
    limits: [
      'Text up to 200 characters',
      '1 JPG or PNG, 5 MB',
      'or 1 MP4, 30 seconds, 10 MB',
    ],
    text: 'Stories follow the same content rules as posts. They are shown to your friends and expire 24 hours after you share them, including any time spent under review.',
  },
  {
    Icon: MessageCircle,
    title: 'Comments and messages',
    limits: ['Up to 2,000 characters'],
    text: 'Comments, message text and pictures sent in chat are checked too. Content that does not pass is not sent.',
  },
];

const RESPONSIBILITIES = [
  'Treat people with respect, including when you disagree.',
  'Only share content you have the right to share.',
  'Never deceive or scam other people. Scams are not a separate category in our automated check, so stay careful with offers and links.',
  'Do not try to access accounts that are not yours.',
  'Check your captions as well as your pictures and videos. The rules apply to both.',
];

const PRIVACY = [
  {
    Icon: UserCheck,
    title: 'How we use your information',
    text: 'We use your account details to provide core features such as signing in, connecting with friends, sharing moments and communicating securely.',
  },
  {
    Icon: UsersRound,
    title: 'You control who sees you',
    text: 'You can make your profile public or private. When it is private, only your friends and followers can see your posts and reels.',
  },
  {
    Icon: ScanSearch,
    title: 'Automated checks',
    text: 'What you share is sent to outside AI services, which check it against these rules and sort posts and reels into topics for recommendations.',
  },
  {
    Icon: Lock,
    title: 'Keep your account safe',
    text: 'Use a strong password, keep your login details private and only connect with people you know.',
  },
];

function IconBadge({ icon: Icon, tone = 'accent' }) {
  return (
    <span
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

function Section({ id, title, intro, children }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div>
        <h2 id={id} className="text-xl font-bold text-slate-900">
          {title}
        </h2>
        {intro ? <p className="mt-1 text-sm text-slate-600">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Card({ icon, tone, title, text, children }) {
  return (
    <li className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <IconBadge icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
        {children}
      </div>
    </li>
  );
}

function PolicyContent() {
  return (
    <div className="space-y-10">
      <header className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
        <IconBadge icon={ShieldCheck} />
        <h1 className="mt-4 text-2xl font-bold text-slate-900 sm:text-3xl">
          Community Guidelines &amp; Privacy Policy
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
          What you can share on FriendsBook, what you cannot, how your posts and
          stories are checked, and how we look after your information.
        </p>
      </header>

      <Section id="eligible" title="What you can share">
        <ul className="grid gap-3 sm:grid-cols-3">
          {ELIGIBLE.map(({ Icon, title, text }) => (
            <li key={title} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <IconBadge icon={Icon} tone="success" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="prohibited"
        title="What you cannot share"
        intro="These rules apply to posts, reels and stories, including captions."
      >
        <ul className="grid gap-3 sm:grid-cols-2">
          {PROHIBITED.map(({ Icon, title, text, severe }) => (
            <Card key={title} icon={Icon} tone="danger" title={title} text={text}>
              {severe ? (
                <p className="mt-3 flex gap-2 text-xs leading-relaxed text-rose-700">
                  <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold">Can suspend your account:</strong>{' '}
                    {severe}
                  </span>
                </p>
              ) : null}
            </Card>
          ))}
        </ul>
      </Section>

      <Section id="process" title="How content is checked">
        <ol className="grid gap-3 sm:grid-cols-3">
          {STEPS.map(({ Icon, title, text }, index) => (
            <li key={title} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <IconBadge icon={Icon} />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                {index + 1}. {title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
        <h3 className="pt-2 text-base font-semibold text-slate-900">Possible results</h3>
        <ul className="space-y-3">
          {OUTCOMES.map(({ Icon, tone, title, text }) => (
            <Card key={title} icon={Icon} tone={tone} title={title} text={text} />
          ))}
        </ul>
        <div className="flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <MailQuestion
            className="mt-0.5 h-5 w-5 shrink-0 text-violet-600"
            aria-hidden="true"
          />
          <p className="text-sm leading-relaxed text-slate-600">
            <strong className="font-semibold text-slate-900">Think we got it wrong?</strong>{' '}
            Reply to the email about the decision and explain why. Our team will
            look at it and let you know the outcome.
          </p>
        </div>
      </Section>

      <Section
        id="formats"
        title="Posts and stories guidelines"
        intro="The content rules are the same everywhere. The limits depend on what you share."
      >
        <ul className="grid gap-3 sm:grid-cols-2">
          {FORMATS.map(({ Icon, title, limits, text }) => (
            <Card key={title} icon={Icon} tone="info" title={title} text={text}>
              <ul className="mt-3 flex flex-wrap gap-2" aria-label={`${title} limits`}>
                {limits.map((limit) => (
                  <li
                    key={limit}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {limit}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </ul>
      </Section>

      <Section id="responsibilities" title="Your responsibilities">
        <ul className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          {RESPONSIBILITIES.map((item) => (
            <li key={item} className="flex gap-3 text-sm leading-relaxed text-slate-600">
              <CircleCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              {item}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="privacy" title="Your privacy">
        <ul className="grid gap-3 sm:grid-cols-2">
          {PRIVACY.map(({ Icon, title, text }) => (
            <Card key={title} icon={Icon} title={title} text={text} />
          ))}
        </ul>
        <p className="text-sm text-slate-600">
          If you have questions about privacy on FriendsBook, please contact support
          through the channels provided in your account experience.
        </p>
      </Section>
    </div>
  );
}

function PrivacyPage() {
  const { accessToken, user } = useSelector((state) => state.auth);

  // Inside the app shell, calls, messages and notifications keep working while reading.
  if (accessToken && user?.onboardingCompleted) {
    return (
      <AppShell title="Privacy Policy">
        <Link
          to="/app"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Feed
        </Link>
        <PolicyContent />
      </AppShell>
    );
  }

  return (
    <div className="fb-landing min-h-screen">
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="fb-brand text-sm font-semibold text-[var(--fb-navy)]"
          >
            ← FriendsBook
          </Link>
          <ThemeToggle />
        </div>
        <PolicyContent />
      </main>
    </div>
  );
}

export default PrivacyPage;
