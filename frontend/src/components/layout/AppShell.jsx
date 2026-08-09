import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { logoutUser } from '../../features/auth/authSlice';
import {
  notificationReceived,
  resetNotificationsState,
} from '../../features/notifications/notificationsSlice';
import {
  connectNotificationsSocket,
  disconnectNotificationsSocket,
} from '../../services/socket';
import NotificationsBell from '../notifications/NotificationsBell';

function AppShell({ title, children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { accessToken, user } = useSelector((state) => state.auth);

  useEffect(() => {
    if (!accessToken) {
      disconnectNotificationsSocket();
      return undefined;
    }

    connectNotificationsSocket(accessToken, (payload) => {
      dispatch(notificationReceived(payload));
    });

    return () => {
      disconnectNotificationsSocket();
    };
  }, [accessToken, dispatch]);

  const onLogout = async () => {
    disconnectNotificationsSocket();
    dispatch(resetNotificationsState());
    await dispatch(logoutUser());
    navigate('/login');
  };

  if (!accessToken) return null;

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
              FriendsBook
            </p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">{title}</h1>
            {user?.fullName ? (
              <p className="mt-1 text-sm text-slate-500">Signed in as {user.fullName}</p>
            ) : null}
          </div>
          <nav className="flex flex-wrap items-center gap-2">
            <Link
              to="/app"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Home
            </Link>
            <Link
              to="/friends"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Friends
            </Link>
            <NotificationsBell />
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Logout
            </button>
          </nav>
        </header>
        {children}
      </div>
    </main>
  );
}

export default AppShell;
