import { useEffect, useRef } from 'react';
import { Mail, ShieldAlert } from 'lucide-react';

/**
 * Shown once when moderation suspends the signed-in account.
 * The only action is OK, which signs the user out (handled by the caller).
 */
function SuspensionDialog({ notice, busy, onConfirm }) {
  const okRef = useRef(null);

  useEffect(() => {
    okRef.current?.focus();
  }, []);

  const category = notice?.categoryLabel || 'Community Guidelines violation';
  const content = notice?.contentLabel || 'content';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="suspension-title"
        aria-describedby="suspension-body"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200"
      >
        <div className="flex items-center gap-3 bg-rose-50 px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="suspension-title" className="text-base font-semibold text-slate-900">
              Your account has been suspended
            </h2>
            <p className="text-sm text-rose-800">Community Guidelines violation</p>
          </div>
        </div>

        <div id="suspension-body" className="space-y-3 px-5 py-4 text-sm text-slate-700">
          <div className="rounded-xl border border-slate-200 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Guideline violated</p>
            <p className="mt-0.5 font-semibold text-slate-900">{category}</p>
            {notice?.explanation ? <p className="mt-1">{notice.explanation}</p> : null}
          </div>
          <p>
            {notice?.contentRemoved === false
              ? `Your ${content} was not published.`
              : `Your ${content} was removed because it does not meet the FriendsBook Community Guidelines. It is no longer visible to anyone.`}
          </p>
          <p>
            Your account has been <strong>temporarily suspended</strong>. You will not be able to log in
            while the suspension is active. Your friends, followers and messages have not been deleted.
          </p>
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <span>Further details, and how to request a review, have been sent to your registered email address.</span>
          </p>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3">
          <button
            ref={okRef}
            type="button"
            className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
            disabled={busy}
            onClick={onConfirm}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

export default SuspensionDialog;
