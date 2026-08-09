import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { fetchCurrentUser } from '../features/auth/authSlice';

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

  if (!accessToken) return null;

  return (
    <AppShell title="Home">
      <div className="rounded-2xl bg-white/90 p-8 shadow-sm ring-1 ring-slate-200">
        <p className="text-slate-600">
          Authentication and social graph are available. Notifications are live
          for friend requests, acceptances, declines, and follows.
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
          <Link
            to="/"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Landing
          </Link>
        </div>
      </div>
    </AppShell>
  );
}

export default AppHomePage;
