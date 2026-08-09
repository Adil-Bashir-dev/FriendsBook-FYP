import { configureStore } from '@reduxjs/toolkit';
import appReducer from '../features/app/appSlice';
import authReducer from '../features/auth/authSlice';
import friendsReducer from '../features/friends/friendsSlice';
import notificationsReducer from '../features/notifications/notificationsSlice';

export const store = configureStore({
  reducer: {
    app: appReducer,
    auth: authReducer,
    friends: friendsReducer,
    notifications: notificationsReducer,
  },
});

