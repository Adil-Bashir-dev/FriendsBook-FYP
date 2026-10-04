import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import AppShell from '../components/layout/AppShell';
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

function FriendsPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);
  const { friends, incoming, outgoing, searchResults, error, info, status } =
    useSelector((state) => state.friends);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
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
    () => (incoming || []).filter((r) => r.receiverId === myId && r.status === 'PENDING'),
    [incoming, myId],
  );
  const outgoingRequests = useMemo(
    () => (outgoing || []).filter((r) => r.senderId === myId && r.status === 'PENDING'),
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

  if (!accessToken) return null;

  return (
    <AppShell title="Friends & Follow">
      <Alert type="error" message={error} />
      <Alert type="success" message={info} />

      <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Find people</h2>
        <form className="mt-3 flex gap-2" onSubmit={onSearch}>
          <input
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            {status === 'loading' ? 'Searching…' : 'Search'}
          </button>
        </form>
        <ul className="mt-4 space-y-2">
          {searchResults.map((u) => (
            <li
              key={u.id}
              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
            >
              <div>
                <p className="font-medium text-slate-900">{u.fullName}</p>
                <p className="text-xs text-slate-500">{u.email}</p>
              </div>
              <Link
                to={`/users/${u.id}`}
                className="text-sm font-medium text-slate-800 underline"
              >
                View
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Incoming requests</h2>
        <ul className="mt-3 space-y-2">
          {incomingRequests.length === 0 ? (
            <li className="text-sm text-slate-500">No incoming requests.</li>
          ) : (
            incomingRequests.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="text-sm text-slate-800">
                  {r.sender?.fullName || r.senderId}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                    onClick={async () => {
                      await dispatch(acceptFriendRequest(r.id));
                      refreshLists();
                    }}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                    onClick={async () => {
                      await dispatch(rejectFriendRequest(r.id));
                      refreshLists();
                    }}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Outgoing requests</h2>
        <ul className="mt-3 space-y-2">
          {outgoingRequests.length === 0 ? (
            <li className="text-sm text-slate-500">No outgoing requests.</li>
          ) : (
            outgoingRequests.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="text-sm text-slate-800">
                  {r.receiver?.fullName || r.receiverId}
                </span>
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                  onClick={async () => {
                    await dispatch(cancelFriendRequest(r.id));
                    refreshLists();
                  }}
                >
                  Cancel
                </button>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-2xl bg-white/90 p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Friends</h2>
        <ul className="mt-3 space-y-2">
          {friends.length === 0 ? (
            <li className="text-sm text-slate-500">No friends yet.</li>
          ) : (
            friends.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
              >
                <div>
                  <p className="font-medium text-slate-900">{f.fullName}</p>
                  <p className="text-xs text-slate-500">{f.email}</p>
                </div>
                <Link
                  to={`/users/${f.id}`}
                  className="text-sm font-medium text-slate-800 underline"
                >
                  Profile
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
    </AppShell>
  );
}

export default FriendsPage;
