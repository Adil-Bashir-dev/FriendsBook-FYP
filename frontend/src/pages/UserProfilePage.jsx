import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Alert from '../components/auth/Alert';
import {
  cancelFriendRequest,
  clearFriendsMessages,
  followUser,
  loadFollowers,
  loadFollowing,
  loadUserProfile,
  rejectFriendRequest,
  acceptFriendRequest,
  sendFriendRequest,
  unfollowUser,
} from '../features/friends/friendsSlice';

function UserProfilePage() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken } = useSelector((state) => state.auth);
  const { selectedProfile, followers, following, error, info } = useSelector(
    (state) => state.friends,
  );

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(clearFriendsMessages());
    dispatch(loadUserProfile(id));
    dispatch(loadFollowers(id));
    dispatch(loadFollowing(id));
  }, [accessToken, dispatch, id, navigate]);

  if (!selectedProfile?.user) {
    return (
      <main className="min-h-screen px-4 py-10">
        <p className="text-center text-slate-600">Loading profile…</p>
      </main>
    );
  }

  const { user, relationship } = selectedProfile;
  const refresh = () => {
    dispatch(loadUserProfile(id));
    dispatch(loadFollowers(id));
    dispatch(loadFollowing(id));
  };

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/friends" className="text-sm font-medium text-slate-700">
            ← Friends
          </Link>
        </div>

        <Alert type="error" message={error} />
        <Alert type="success" message={info} />

        <section className="rounded-2xl bg-white/90 p-6 ring-1 ring-slate-200">
          <h1 className="text-2xl font-bold text-slate-900">{user.fullName}</h1>
          <p className="mt-1 text-sm text-slate-500">{user.email}</p>
          {user.bio ? <p className="mt-3 text-slate-700">{user.bio}</p> : null}

          <div className="mt-4 flex gap-4 text-sm text-slate-600">
            <span>{followers.length} followers</span>
            <span>{following.length} following</span>
          </div>

          {!relationship.isSelf ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {relationship.isFriend ? (
                <span className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
                  Friends
                </span>
              ) : relationship.pendingOutgoing ? (
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                  onClick={async () => {
                    await dispatch(
                      cancelFriendRequest(relationship.pendingOutgoing.id),
                    );
                    refresh();
                  }}
                >
                  Cancel Request
                </button>
              ) : relationship.pendingIncoming ? (
                <>
                  <button
                    type="button"
                    className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                    onClick={async () => {
                      await dispatch(
                        acceptFriendRequest(relationship.pendingIncoming.id),
                      );
                      refresh();
                    }}
                  >
                    Accept Request
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                    onClick={async () => {
                      await dispatch(
                        rejectFriendRequest(relationship.pendingIncoming.id),
                      );
                      refresh();
                    }}
                  >
                    Decline
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                  onClick={async () => {
                    await dispatch(sendFriendRequest(user.id));
                    refresh();
                  }}
                >
                  Add Friend
                </button>
              )}

              {relationship.isFollowing ? (
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                  onClick={async () => {
                    await dispatch(unfollowUser(user.id));
                    refresh();
                  }}
                >
                  Unfollow
                </button>
              ) : (
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium"
                  onClick={async () => {
                    await dispatch(followUser(user.id));
                    refresh();
                  }}
                >
                  Follow
                </button>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">This is your profile.</p>
          )}
        </section>
      </div>
    </main>
  );
}

export default UserProfilePage;
