import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  projectName: 'FriendsBook',
  message: 'Connect. Share. Belong.',
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {},
});

export default appSlice.reducer;
