import { configureStore } from '@reduxjs/toolkit';
import appReducer from '../features/app/appSlice';
import authReducer from '../features/auth/authSlice';
import chatReducer from '../features/chat/chatSlice';
import feedReducer from '../features/feed/feedSlice';
import friendsReducer from '../features/friends/friendsSlice';
import marketplaceReducer from '../features/marketplace/marketplaceSlice';
import notificationsReducer from '../features/notifications/notificationsSlice';
import storiesReducer from '../features/stories/storiesSlice';

export const store = configureStore({
  reducer: {
    app: appReducer,
    auth: authReducer,
    friends: friendsReducer,
    notifications: notificationsReducer,
    feed: feedReducer,
    stories: storiesReducer,
    chat: chatReducer,
    marketplace: marketplaceReducer,
  },
});

