import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout';
import {
  fetchCurrentUser,
  setSessionFromGoogle,
} from '../features/auth/authSlice';

function GoogleCallbackPage() {
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    const accessToken = params.get('accessToken');
    const refreshToken = params.get('refreshToken');

    if (!accessToken || !refreshToken) {
      setError('Google sign-in did not return valid tokens.');
      return;
    }

    dispatch(setSessionFromGoogle({ accessToken, refreshToken }));
    dispatch(fetchCurrentUser()).finally(() => {
      navigate('/app');
    });
  }, [dispatch, navigate, params]);

  return (
    <AuthLayout title="Google sign-in" subtitle="Completing authentication…">
      {error ? (
        <p className="text-sm text-rose-700">{error}</p>
      ) : (
        <p className="text-sm text-slate-600">Please wait…</p>
      )}
    </AuthLayout>
  );
}

export default GoogleCallbackPage;
