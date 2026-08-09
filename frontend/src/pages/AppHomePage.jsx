import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { fetchCurrentUser, logoutUser } from '../features/auth/authSlice';

function AppHomePage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user, accessToken } = useSelector((state) => state.auth);

  useEffect(() => {
    if (!accessToken) {
      navigate('/login');
      return;
    }
    dispatch(fetchCurrentUser());
  }, [accessToken, dispatch, navigate]);

  const onLogout = async () => {
    await dispatch(logoutUser());
    navigate('/login');
  };

  if (!accessToken) return null;

  return (
    <main className="min-h-screen px-6 py-10">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white/90 p-8 shadow-sm ring-1 ring-slate-200">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
          FriendsBook
        </p>
        <h1 className="mt-3 text-3xl font-bold text-slate-900">
          Authentication successful
        </h1>
        <p className="mt-2 text-slate-600">
          M1 auth is working. Social features arrive in later milestones.
        </p>

        <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <p>
            <span className="font-medium">Name:</span> {user?.fullName || '…'}
          </p>
          <p className="mt-1">
            <span className="font-medium">Email:</span> {user?.email || '…'}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/friends"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Friends & Follow
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Logout
          </button>
          <Link
            to="/"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Landing
          </Link>
        </div>
      </div>
    </main>
  );
}

export default AppHomePage;
