import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import NotificationsBell from '../components/notifications/NotificationsBell';

function NotificationsPage() {
  const navigate = useNavigate();
  const accessToken = useSelector((state) => state.auth.accessToken);

  useEffect(() => {
    if (!accessToken) navigate('/login');
  }, [accessToken, navigate]);

  if (!accessToken) return null;

  return (
    <AppShell title="Notifications">
      <NotificationsBell />
    </AppShell>
  );
}

export default NotificationsPage;
