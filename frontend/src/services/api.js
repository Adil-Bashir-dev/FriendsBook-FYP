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
    const rawMessage = data?.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join(', ')
      : typeof rawMessage === 'object' && rawMessage !== null
        ? rawMessage.message || 'Request failed'
        : rawMessage || 'Request failed';
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    error.moderation = data?.moderation || rawMessage?.moderation || null;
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
  saveInterests: (interests, accessToken) =>
    request('/users/me/interests', { method: 'PUT', body: { interests }, accessToken }),
  setVisibility: (visibility, accessToken) =>
    request('/users/me/visibility', { method: 'PATCH', body: { visibility }, accessToken }),
  changePassword: (body, accessToken) =>
    request('/users/me/password', { method: 'PATCH', body, accessToken }),
  removeAvatar: (accessToken) =>
    request('/users/me/avatar', { method: 'DELETE', accessToken }),
  removeCover: (accessToken) =>
    request('/users/me/cover', { method: 'DELETE', accessToken }),
  uploadCover: async (file, accessToken) => {
    const form = new FormData();
    form.append('cover', file);
    const response = await fetch(`${API_BASE_URL}/users/me/cover`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      throw Object.assign(
        new Error(Array.isArray(raw) ? raw.join(', ') : raw || 'Could not update cover photo'),
        { status: response.status },
      );
    }
    return data;
  },
  uploadAvatar: async (file, accessToken) => {
    const form = new FormData();
    form.append('avatar', file);
    const response = await fetch(`${API_BASE_URL}/users/me/avatar`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      const message = Array.isArray(raw)
        ? raw.join(', ')
        : raw || 'Could not update profile picture';
      throw new Error(message);
    }
    return data;
  },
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

export const feedApi = {
  getFeed: (accessToken, cursor) =>
    request(`/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { accessToken }),
  createPost: async ({ content, files, backgroundColor }, accessToken) => {
    const form = new FormData();
    form.append('content', content || '');
    if (backgroundColor) form.append('backgroundColor', backgroundColor);
    (files || []).forEach((file) => form.append('media', file));
    const response = await fetch(`${API_BASE_URL}/posts`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      const message =
        typeof raw === 'object' && raw !== null
          ? raw.message || 'Failed to create post'
          : raw || 'Failed to create post';
      throw Object.assign(new Error(message), {
        status: response.status,
        data,
        moderation: data?.moderation || raw?.moderation || null,
      });
    }
    return data;
  },
  createReel: async ({ caption, file }, accessToken) => {
    const form = new FormData();
    form.append('caption', caption || '');
    if (file) form.append('video', file);
    const response = await fetch(`${API_BASE_URL}/reels`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      const message =
        typeof raw === 'object' && raw !== null
          ? raw.message || 'Failed to create reel'
          : raw || 'Failed to create reel';
      throw Object.assign(new Error(message), {
        status: response.status,
        data,
        moderation: data?.moderation || raw?.moderation || null,
      });
    }
    return data;
  },
  getModerationStatus: (contentId, accessToken) =>
    request(`/moderation/status/${contentId}`, { accessToken }),
  reactToPost: (postId, reaction, accessToken) =>
    request(`/posts/${postId}/reaction`, { method: 'PUT', body: { reaction }, accessToken }),
  removeReaction: (postId, accessToken) =>
    request(`/posts/${postId}/reaction`, { method: 'DELETE', accessToken }),
  dislikePost: (postId, accessToken) =>
    request(`/posts/${postId}/dislike`, { method: 'POST', accessToken }),
  deletePost: (postId, accessToken) =>
    request(`/posts/${postId}`, { method: 'DELETE', accessToken }),
  listComments: (postId, accessToken) =>
    request(`/posts/${postId}/comments`, { accessToken }),
  listLikers: (postId, accessToken) =>
    request(`/posts/${postId}/likes`, { accessToken }),
  listSharers: (postId, accessToken) =>
    request(`/posts/${postId}/shares`, { accessToken }),
  addComment: (postId, content, accessToken) =>
    request(`/posts/${postId}/comments`, {
      method: 'POST',
      body: { content },
      accessToken,
    }),
  likeReel: (reelId, accessToken) =>
    request(`/reels/${reelId}/like`, { method: 'POST', accessToken }),
  unlikeReel: (reelId, accessToken) =>
    request(`/reels/${reelId}/like`, { method: 'DELETE', accessToken }),
  deleteReel: (reelId, accessToken) =>
    request(`/reels/${reelId}`, { method: 'DELETE', accessToken }),
  listReelLikers: (reelId, accessToken) =>
    request(`/reels/${reelId}/likes`, { accessToken }),
  listReelSharers: (reelId, accessToken) =>
    request(`/reels/${reelId}/shares`, { accessToken }),
  shareReel: (reelId, accessToken) =>
    request(`/reels/${reelId}/share`, { method: 'POST', accessToken }),
  listReelComments: (reelId, accessToken) =>
    request(`/reels/${reelId}/comments`, { accessToken }),
  addReelComment: (reelId, content, accessToken) =>
    request(`/reels/${reelId}/comments`, {
      method: 'POST',
      body: { content },
      accessToken,
    }),
  listReels: (accessToken) => request('/reels', { accessToken }),
  listAuthorReels: (userId, accessToken) =>
    request(`/reels/author/${userId}`, { accessToken }),
  sharePost: (postId, accessToken) =>
    request(`/posts/${postId}/share`, { method: 'POST', accessToken }),
  getPost: (postId, accessToken) => request(`/posts/${postId}`, { accessToken }),
  listAuthorPosts: (userId, accessToken) =>
    request(`/posts/author/${userId}`, { accessToken }),
};

export const chatApi = {
  listConversations: (accessToken) =>
    request('/conversations', { accessToken }),
  searchFriends: (q, accessToken) =>
    request(`/conversations/friends?q=${encodeURIComponent(q)}`, { accessToken }),
  getOrCreateConversation: (friendId, accessToken) =>
    request('/conversations', {
      method: 'POST',
      body: { friendId },
      accessToken,
    }),
  listMessages: (conversationId, { before, limit = 30 } = {}, accessToken) => {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    if (limit) params.set('limit', String(limit));
    const q = params.toString();
    return request(
      `/conversations/${conversationId}/messages${q ? `?${q}` : ''}`,
      { accessToken },
    );
  },
  uploadImage: async (file, accessToken) => {
    const form = new FormData();
    form.append('image', file);
    const response = await fetch(`${API_BASE_URL}/conversations/media`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(data.message || 'Failed to upload image'), {
        status: response.status,
        data,
      });
    }
    return data;
  },
  uploadVideo: async (file, accessToken) => {
    const form = new FormData();
    form.append('video', file);
    const response = await fetch(`${API_BASE_URL}/conversations/video`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const rawMessage = data?.message;
      const message = Array.isArray(rawMessage)
        ? rawMessage.join(', ')
        : rawMessage || 'Failed to upload video';
      throw Object.assign(new Error(message), {
        status: response.status,
        data,
      });
    }
    return data;
  },
  uploadAudio: async (file, durationSeconds, accessToken) => {
    const form = new FormData();
    form.append('audio', file);
    if (durationSeconds != null && Number.isFinite(durationSeconds)) {
      form.append('durationSeconds', String(durationSeconds));
    }
    const response = await fetch(`${API_BASE_URL}/conversations/audio`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const rawMessage = data?.message;
      const message = Array.isArray(rawMessage)
        ? rawMessage.join(', ')
        : rawMessage || 'Failed to upload audio';
      throw Object.assign(new Error(message), {
        status: response.status,
        data,
      });
    }
    return data;
  },
};

export const storiesApi = {
  list: (accessToken) => request('/stories', { accessToken }),
  create: async (
    { file, caption, durationSeconds, backgroundColor } = {},
    accessToken,
  ) => {
    const form = new FormData();
    if (file) form.append('media', file);
    if (caption) form.append('caption', caption);
    if (durationSeconds != null && Number.isFinite(durationSeconds)) {
      form.append('durationSeconds', String(durationSeconds));
    }
    if (backgroundColor) form.append('backgroundColor', backgroundColor);
    const response = await fetch(`${API_BASE_URL}/stories`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      const message =
        typeof raw === 'object' && raw !== null
          ? raw.message || 'Failed to create story'
          : raw || 'Failed to create story';
      throw Object.assign(new Error(message), {
        status: response.status,
        data,
        moderation: data?.moderation || raw?.moderation || null,
      });
    }
    return data;
  },
  getOne: (storyId, accessToken) =>
    request(`/stories/${storyId}`, { accessToken }),
  viewers: (storyId, accessToken) =>
    request(`/stories/${storyId}/viewers`, { accessToken }),
  like: (storyId, accessToken) =>
    request(`/stories/${storyId}/like`, { method: 'POST', accessToken }),
  remove: (storyId, accessToken) =>
    request(`/stories/${storyId}`, { method: 'DELETE', accessToken }),
};

export const marketplaceApi = {
  listAds: (params = {}, accessToken) => {
    const q = new URLSearchParams();
    if (params.category) q.set('category', params.category);
    if (params.location) q.set('location', params.location);
    if (params.sort) q.set('sort', params.sort);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request(`/marketplace/ads${qs ? `?${qs}` : ''}`, { accessToken });
  },
  searchAds: (params = {}, accessToken) => {
    const q = new URLSearchParams();
    if (params.q) q.set('q', params.q);
    if (params.category) q.set('category', params.category);
    if (params.location) q.set('location', params.location);
    if (params.sort) q.set('sort', params.sort);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request(`/marketplace/ads/search${qs ? `?${qs}` : ''}`, {
      accessToken,
    });
  },
  trending: (accessToken) =>
    request('/marketplace/trending', { accessToken }),
  getAd: (externalId, accessToken) =>
    request(`/marketplace/ads/${encodeURIComponent(externalId)}`, {
      accessToken,
    }),
  myListings: (accessToken) => request('/marketplace/listings/mine', { accessToken }),
  saveListing: async ({ listing, images, keptImages, imagePlan, accessToken }) => {
    const form = new FormData();
    Object.entries(listing).forEach(([key, value]) => {
      if (key === 'id') return;
      form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value ?? ''));
    });
    if (keptImages) form.append('keptImages', JSON.stringify(keptImages));
    if (imagePlan) form.append('imagePlan', JSON.stringify(imagePlan));
    (images || []).forEach((file) => form.append('images', file));
    const response = await fetch(
      `${API_BASE_URL}/marketplace/listings${listing.id ? `/${listing.id}` : ''}`,
      {
        method: listing.id ? 'PATCH' : 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: form,
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const raw = data?.message;
      throw new Error(Array.isArray(raw) ? raw.join(', ') : raw || 'Could not save listing');
    }
    return data;
  },
  deleteListing: (id, accessToken) =>
    request(`/marketplace/listings/${id}`, { method: 'DELETE', accessToken }),
  markSold: (id, accessToken) =>
    request(`/marketplace/listings/${id}/sold`, { method: 'POST', accessToken }),
  cart: (accessToken) => request('/marketplace/cart', { accessToken }),
  addToCart: (body, accessToken) =>
    request('/marketplace/cart', { method: 'POST', body, accessToken }),
  removeFromCart: (listingId, accessToken) =>
    request(`/marketplace/cart/${listingId}`, { method: 'DELETE', accessToken }),
  checkout: (body, accessToken) =>
    request('/marketplace/orders/checkout', { method: 'POST', body, accessToken }),
  /** Returns { url } for the SafePay hosted checkout, or { alreadyPaid: true }. */
  startSafepay: (orderId, accessToken) =>
    request(`/marketplace/payments/safepay/${orderId}/start`, { method: 'POST', accessToken }),
  myOrders: (accessToken) => request('/marketplace/orders', { accessToken }),
  mySales: (accessToken) => request('/marketplace/sales', { accessToken }),
  getOrder: (id, accessToken) => request(`/marketplace/orders/${id}`, { accessToken }),
  updateOrder: (id, status, accessToken) =>
    request(`/marketplace/orders/${id}`, { method: 'PATCH', body: { status }, accessToken }),
  reviewOrder: (id, body, accessToken) =>
    request(`/marketplace/orders/${id}/review`, { method: 'POST', body, accessToken }),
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
  unfriend: (userId, accessToken) =>
    request(`/friends/${userId}`, { method: 'DELETE', accessToken }),
  follow: (userId, accessToken) =>
    request(`/users/${userId}/follow`, { method: 'POST', accessToken }),
  unfollow: (userId, accessToken) =>
    request(`/users/${userId}/follow`, { method: 'DELETE', accessToken }),
  listFollowers: (userId, accessToken) =>
    request(`/users/${userId}/followers`, { accessToken }),
  listFollowing: (userId, accessToken) =>
    request(`/users/${userId}/following`, { accessToken }),
  listUserFriends: (userId, accessToken) =>
    request(`/users/${userId}/friends`, { accessToken }),
};

export function getGoogleAuthUrl() {
  return `${API_BASE_URL}/auth/google`;
}

export { API_BASE_URL };
