import { useEffect, useMemo, useState } from 'react';
import { Check, Inbox, Search, Send, UserPlus, Users, X } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
import Toasts from '../components/ui/Toasts';
import ProfileImage from '../components/ProfileImage';
import { nameInitials } from '../utils/nameInitials';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  clearFriendsMessages,
  clearSearchResults,
  loadFriends,
  loadRequests,
  rejectFriendRequest,
  searchUsers,
} from '../features/friends/friendsSlice';

function PersonFace({ person, name }) {
  return (
    <ProfileImage
      src={person?.profilePicture}
      className="h-11 w-11 shrink-0 rounded-full object-cover"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
        {nameInitials(name) || '?'}
      </span>
    </ProfileImage>
  );
}

function RequestCard({ person, detail, actions }) {
  const name = person?.fullName || 'User';
  const identity = (
    <>
      <PersonFace person={person} name={name} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-[color:var(--fb-text)]">{name}</span>
        {detail ? <span className="mt-0.5 block truncate text-xs text-slate-500">{detail}</span> : null}
      </span>
    </>
  );
  return (
    <li className="rounded-[1.15rem] border border-[color:var(--fb-border)] bg-[color:var(--fb-surface)] px-3 py-3 transition hover:bg-[color:var(--fb-hover)] sm:px-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {person?.id ? (
          <Link to={`/users/${person.id}`} className="flex min-w-0 items-center gap-3">
            {identity}
          </Link>
        ) : (
          <div className="flex min-w-0 items-center gap-3">{identity}</div>
        )}
        <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
      </div>
    </li>
  );
}

function FriendsPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const { incoming, outgoing, searchResults, error, info, status } = useSelector(
    (state) => state.friends,
  );
  const [query, setQuery] = useState('');
  const [pendingId, setPendingId] = useState('');

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(clearFriendsMessages());
    dispatch(loadFriends());
    dispatch(loadRequests());
  }, [accessToken, dispatch, navigate]);

  useEffect(() => {
    if (!info) return undefined;
    const timer = window.setTimeout(() => {
      dispatch(clearFriendsMessages());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [info, dispatch]);

  const myId = user?.id;
  const incomingRequests = useMemo(
    () => (incoming || []).filter((request) => request.receiverId === myId && request.status === 'PENDING'),
    [incoming, myId],
  );
  const outgoingRequests = useMemo(
    () => (outgoing || []).filter((request) => request.senderId === myId && request.status === 'PENDING'),
    [outgoing, myId],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      dispatch(clearSearchResults());
      return undefined;
    }
    const timer = window.setTimeout(() => {
      dispatch(clearFriendsMessages());
      dispatch(searchUsers(trimmed));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, dispatch]);

  const onSearch = (event) => {
    event.preventDefault();
    const trimmed = query.trim();
    dispatch(clearFriendsMessages());
    if (!trimmed) {
      dispatch(clearSearchResults());
      return;
    }
    dispatch(searchUsers(trimmed));
  };

  const refreshLists = () => {
    dispatch(loadFriends());
    dispatch(loadRequests());
  };

  const runRequestAction = async (requestId, action) => {
    if (pendingId) return;
    setPendingId(requestId);
    await dispatch(action(requestId));
    refreshLists();
    setPendingId('');
  };

  if (!accessToken) return null;

  return (
    <AppShell title="Friends">
      <Toasts>
        <Alert type="error" message={error} />
        <Alert type="success" message={info} />
      </Toasts>

      <section className="overflow-hidden rounded-2xl bg-white/90 ring-1 ring-slate-200">
        <div className="border-b border-[color:var(--fb-border)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--fb-accent)_18%,var(--fb-surface)),color-mix(in_srgb,var(--fb-glow)_10%,var(--fb-surface)))] px-4 py-4 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--fb-accent)] text-[color:var(--fb-on-accent)] shadow-[0_10px_24px_color-mix(in_srgb,var(--fb-accent)_35%,transparent)]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">Friends</h2>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                Requests waiting for you, and requests you have sent.
              </p>
            </div>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Search className="h-4 w-4 text-[color:var(--fb-accent)]" aria-hidden="true" />
            Find people
          </h3>
          <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={onSearch}>
            <input
              className="min-w-0 flex-1 rounded-full border border-[color:var(--fb-border)] px-4 py-2.5 text-sm"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or email"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[color:var(--fb-accent)] px-4 py-2.5 text-sm font-semibold text-[color:var(--fb-on-accent)] hover:opacity-90"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {status === 'loading' ? 'Searching…' : 'Find People'}
            </button>
          </form>
          <ul className="mt-4 space-y-2">
            {searchResults.map((person) => (
              <li key={person.id}>
                <Link
                  to={`/users/${person.id}`}
                  className="flex items-center gap-3 rounded-[1.15rem] border border-[color:var(--fb-border)] bg-[color:var(--fb-elevated)] px-3 py-2.5 transition hover:bg-[color:var(--fb-hover)]"
                >
                  <PersonFace person={person} name={person.fullName} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[color:var(--fb-text)]">
                      {person.fullName}
                    </span>
                    <span className="block truncate text-xs text-slate-500">{person.email}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--fb-accent-2)_18%,var(--fb-surface))] text-[color:var(--fb-accent-2)]">
                <Inbox className="h-4 w-4" aria-hidden="true" />
              </span>
              Incoming Requests
            </h2>
            <span className="rounded-full bg-[color-mix(in_srgb,var(--fb-accent-2)_16%,var(--fb-surface))] px-2.5 py-1 text-[11px] font-semibold text-[color:var(--fb-accent-2)]">
              {incomingRequests.length}
            </span>
          </div>
          <ul className="space-y-2.5">
            {incomingRequests.length === 0 ? (
              <li className="rounded-[1.15rem] border border-dashed border-[color:var(--fb-border)] px-4 py-8 text-center">
                <Inbox className="mx-auto h-6 w-6 text-[color:var(--fb-accent-2)]" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-900">No incoming requests.</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  New requests from other people will appear here.
                </p>
              </li>
            ) : (
              incomingRequests.map((request) => {
                const person = request.sender;
                const detail = person?.location || person?.email || '';
                const busy = pendingId === request.id;
                return (
                  <RequestCard
                    key={request.id}
                    person={person}
                    detail={detail}
                    actions={
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--fb-accent)] px-3 py-2 text-xs font-semibold text-[color:var(--fb-on-accent)] hover:opacity-90 disabled:opacity-60"
                          onClick={() => runRequestAction(request.id, acceptFriendRequest)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {busy ? 'Saving…' : 'Accept'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--fb-error)_40%,var(--fb-border))] px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-[color:var(--fb-error-bg)] disabled:opacity-60"
                          onClick={() => runRequestAction(request.id, rejectFriendRequest)}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Decline
                        </button>
                      </>
                    }
                  />
                );
              })
            )}
          </ul>
        </section>

        <section className="rounded-2xl bg-white/90 p-4 ring-1 ring-slate-200 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--fb-accent)_16%,var(--fb-surface))] text-[color:var(--fb-accent)]">
                <Send className="h-4 w-4" aria-hidden="true" />
              </span>
              Outgoing Requests
            </h2>
            <span className="rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_14%,var(--fb-surface))] px-2.5 py-1 text-[11px] font-semibold text-[color:var(--fb-accent)]">
              {outgoingRequests.length}
            </span>
          </div>
          <ul className="space-y-2.5">
            {outgoingRequests.length === 0 ? (
              <li className="rounded-[1.15rem] border border-dashed border-[color:var(--fb-border)] px-4 py-8 text-center">
                <Send className="mx-auto h-6 w-6 text-[color:var(--fb-accent)]" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-900">No outgoing requests.</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Requests you send will stay here until they are accepted.
                </p>
              </li>
            ) : (
              outgoingRequests.map((request) => {
                const person = request.receiver;
                const detail = person?.location || person?.email || '';
                const busy = pendingId === request.id;
                return (
                  <RequestCard
                    key={request.id}
                    person={person}
                    detail={detail}
                    actions={
                      <button
                        type="button"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--fb-border)] bg-[color:var(--fb-elevated)] px-3 py-2 text-xs font-semibold text-[color:var(--fb-text)] hover:bg-[color:var(--fb-hover)] disabled:opacity-60"
                        onClick={() => runRequestAction(request.id, cancelFriendRequest)}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        {busy ? 'Saving…' : 'Cancel'}
                      </button>
                    }
                  />
                );
              })
            )}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}

export default FriendsPage;
