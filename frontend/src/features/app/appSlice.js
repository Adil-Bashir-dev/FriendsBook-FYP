import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  projectName: 'FriendsBook',
  milestone: 'M0 — Project Foundation',
  message:
    'Frontend foundation is running with React, Tailwind CSS, and Redux Toolkit.',
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {},
});

export default appSlice.reducer;
