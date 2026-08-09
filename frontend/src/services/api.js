const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const message =
      data?.message ||
      (Array.isArray(data?.message) ? data.message.join(', ') : null) ||
      'Request failed';
    const error = new Error(Array.isArray(message) ? message.join(', ') : message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const authApi = {
  register: (body) => request('/auth/register', { method: 'POST', body }),
  verifyOtp: (body) => request('/auth/verify-otp', { method: 'POST', body }),
  resendOtp: (body) => request('/auth/resend-otp', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  forgotPassword: (body) =>
    request('/auth/forgot-password', { method: 'POST', body }),
  resetPassword: (body) =>
    request('/auth/reset-password', { method: 'POST', body }),
  refresh: (body) => request('/auth/refresh', { method: 'POST', body }),
  logout: (accessToken) =>
    request('/auth/logout', { method: 'POST', accessToken }),
  me: (accessToken) => request('/users/me', { accessToken }),
};

export const notificationsApi = {
  list: (accessToken, { limit = 50, skip = 0 } = {}) =>
    request(`/notifications?limit=${limit}&skip=${skip}`, { accessToken }),
  markRead: (id, accessToken) =>
    request(`/notifications/${id}/read`, { method: 'PATCH', accessToken }),
  markAllRead: (accessToken) =>
    request('/notifications/read-all', { method: 'PATCH', accessToken }),
  clearAll: (accessToken) =>
    request('/notifications', { method: 'DELETE', accessToken }),
};

export const friendsApi = {
  searchUsers: (q, accessToken) =>
    request(`/users/search?q=${encodeURIComponent(q)}`, { accessToken }),
  getUser: (userId, accessToken) => request(`/users/${userId}`, { accessToken }),
  listFriends: (accessToken) => request('/friends', { accessToken }),
  listRequests: (direction, accessToken) =>
    request(`/friends/requests?direction=${direction || 'all'}`, {
      accessToken,
    }),
  sendRequest: (receiverId, accessToken) =>
    request('/friends/requests', {
      method: 'POST',
      body: { receiverId },
      accessToken,
    }),
  acceptRequest: (requestId, accessToken) =>
    request(`/friends/requests/${requestId}/accept`, {
      method: 'POST',
      accessToken,
    }),
  rejectRequest: (requestId, accessToken) =>
    request(`/friends/requests/${requestId}/reject`, {
      method: 'POST',
      accessToken,
    }),
  cancelRequest: (requestId, accessToken) =>
    request(`/friends/requests/${requestId}`, {
      method: 'DELETE',
      accessToken,
    }),
  follow: (userId, accessToken) =>
    request(`/users/${userId}/follow`, { method: 'POST', accessToken }),
  unfollow: (userId, accessToken) =>
    request(`/users/${userId}/follow`, { method: 'DELETE', accessToken }),
  listFollowers: (userId, accessToken) =>
    request(`/users/${userId}/followers`, { accessToken }),
  listFollowing: (userId, accessToken) =>
    request(`/users/${userId}/following`, { accessToken }),
};

export function getGoogleAuthUrl() {
  return `${API_BASE_URL}/auth/google`;
}

export { API_BASE_URL };
