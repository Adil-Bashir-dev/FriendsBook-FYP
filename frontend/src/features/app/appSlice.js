import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  projectName: 'FriendsBook',
  milestone: 'M1 — Authentication',
  message:
    'Frontend foundation is running with React, Tailwind CSS, and Redux Toolkit.',
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {},
});

export default appSlice.reducer;
