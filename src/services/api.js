import axios from 'axios';

// ĐỔI URL này thành backend thật của bạn (Render, ngrok...)
const DEFAULT_API_BASE_URL = 'https://meetup-app-backend-c8au.onrender.com';
const REQUEST_TIMEOUT_MS = 20000;

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/$/, '');

const publicApi = axios.create({ baseURL: API_BASE_URL, timeout: REQUEST_TIMEOUT_MS });
let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export async function pingBackend() {
  const response = await publicApi.get('/');
  return response.data;
}

export function getApiErrorMessage(error, fallback = 'Đã có lỗi xảy ra. Vui lòng thử lại.') {
  if (error.response?.data?.error) return error.response.data.error;
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.';
  }
  if (error.code === 'ERR_NETWORK' || !error.response) {
    return 'Không thể kết nối máy chủ. Kiểm tra mạng và địa chỉ API rồi thử lại.';
  }
  return fallback;
}
// Tạo 1 instance axios riêng để tự động gắn token vào mọi request
export function createApiClient(token) {
  const client = axios.create({ baseURL: API_BASE_URL, timeout: REQUEST_TIMEOUT_MS });
  if (token) {
    client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }
  client.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response?.status === 401) unauthorizedHandler?.();
      return Promise.reject(error);
    }
  );
  return client;
}

// ----- Auth -----
export async function register({ name, email, password }) {
  const response = await publicApi.post('/auth/register', { name, email, password });
  return response.data; // { token, user }
}

export async function login({ email, password }) {
  const response = await publicApi.post('/auth/login', { email, password });
  return response.data; // { token, user }
}

export async function deleteMyAccount(token, { password }) {
  const client = createApiClient(token);
  const response = await client.delete('/auth/me', { data: { password } });
  return response.data;
}

export async function registerPushToken(token, pushToken, platform) {
  const client = createApiClient(token);
  await client.post('/notifications/push-token', { token: pushToken, platform });
}

export async function unregisterPushToken(token, pushToken) {
  await publicApi.delete('/notifications/push-token', {
    data: { token: pushToken },
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ----- Group -----
export async function createGroup(token, { groupName, groupType = 'other', scheduledAt = null, requestId }) {
  const client = createApiClient(token);
  const response = await client.post('/groups', { groupName, groupType, scheduledAt }, {
    timeout: 65000,
    headers: requestId ? { 'Idempotency-Key': requestId } : {},
  });
  return response.data; // { groupId, inviteCode, groupName }
}

export async function getMyGroups(token) {
  const client = createApiClient(token);
  const response = await client.get('/groups');
  return response.data;
}

export async function getMeetupHistory(token) {
  const client = createApiClient(token);
  const response = await client.get('/groups/history');
  return response.data;
}

export async function getNotifications(token, { cursor = null, unreadOnly = false } = {}) {
  const client = createApiClient(token);
  const params = { limit: 20, unreadOnly };
  if (cursor) {
    params.beforeCreatedAt = cursor.beforeCreatedAt;
    params.beforeId = cursor.beforeId;
  }
  const response = await client.get('/notifications', { params });
  return response.data;
}

export async function getUnreadNotificationCount(token) {
  const client = createApiClient(token);
  const response = await client.get('/notifications/unread-count');
  return response.data;
}

export async function markAllNotificationsRead(token) {
  const client = createApiClient(token);
  const response = await client.patch('/notifications/read-all');
  return response.data;
}

// ----- Friends and room invites -----
export async function getFriends(token) {
  const client = createApiClient(token);
  const response = await client.get('/friends');
  return response.data;
}

export async function sendFriendRequest(token, target) {
  const client = createApiClient(token);
  const payload = typeof target === 'string' ? { email: target } : { targetUserId: target.userId };
  const response = await client.post('/friends/requests', payload);
  return response.data;
}

export async function acceptFriendRequest(token, friendshipId) {
  const client = createApiClient(token);
  const response = await client.post(`/friends/requests/${friendshipId}/accept`);
  return response.data;
}

export async function removeFriendship(token, friendshipId) {
  const client = createApiClient(token);
  const response = await client.delete(`/friends/requests/${friendshipId}`);
  return response.data;
}

export async function inviteFriendToGroup(token, { groupId, toUserId }) {
  const client = createApiClient(token);
  const response = await client.post('/friends/room-invites', { groupId, toUserId });
  return response.data;
}

export async function respondToRoomInvite(token, { inviteId, decision }) {
  const client = createApiClient(token);
  const response = await client.post(`/friends/room-invites/${inviteId}/respond`, { decision });
  return response.data;
}

export async function leaveGroup(token, { groupId }) {
  const client = createApiClient(token);
  const response = await client.post(`/groups/${groupId}/leave`);
  return response.data;
}

export async function joinGroup(token, { inviteCode }) {
  const client = createApiClient(token);
  const response = await client.post('/groups/join', { inviteCode });
  return response.data; // { groupId, groupName }
}

export async function getGroupStatus(token, groupId) {
  const client = createApiClient(token);
  const response = await client.get(`/groups/${groupId}/status`);
  return response.data; // { members: [{ userId, name, isLeader, hasSubmitted }], finalizedPlace }
}

export async function updateGroupPlaceCategories(token, groupId, categories) {
  const client = createApiClient(token);
  const response = await client.put(`/groups/${groupId}/place-categories`, { categories });
  return response.data; // { placeCategories, placeCategoriesLocked }
}

// ----- Location -----
export async function submitGPSLocation(token, { groupId, lat, lng, travelMode }) {
  const client = createApiClient(token);
  const response = await client.post(`/groups/${groupId}/location`, {
    source: 'gps',
    lat,
    lng,
    travelMode,
  });
  return response.data;
}

export async function geocodePreview(token, { address }) {
  const client = createApiClient(token);
  const response = await client.post('/geocode-preview', { address });
  return response.data; // { candidates: [{ lat, lng, matchedAddress }] } // { lat, lng, matchedAddress }
}

export async function confirmManualLocation(token, {
  groupId,
  lat,
  lng,
  address,
  travelMode,
}) {
  const client = createApiClient(token);
  const response = await client.post(`/groups/${groupId}/location`, {
    source: 'manual',
    lat,
    lng,
    address,
    travelMode,
  });
  return response.data;
}

export async function reverseGeocode(token, { lat, lng }) {
  const client = createApiClient(token);
  const response = await client.post('/reverse-geocode', { lat, lng });
  return response.data; // { address }
}

// ----- Suggestions -----
export async function getSuggestions(token, groupId, radiusMeters) {
  const client = createApiClient(token);
  const response = await client.get(`/groups/${groupId}/suggest`, {
    params: radiusMeters ? { radius: radiusMeters } : undefined,
  });
  return response.data; // Includes geometric centers and per-member travel-time estimates.
}

export async function getRouteToSuggestion(token, groupId, { lat, lng }) {
  const client = createApiClient(token);
  // Routing can include a provider attempt followed by a fallback route request.
  const response = await client.post(
    `/groups/${groupId}/route`,
    { lat, lng },
    { timeout: 30000 }
  );
  return response.data; // { coordinates: [[lng, lat], ...], distanceMeters, durationSeconds, travelMode }
}

// ----- Vote -----
export async function castVote(token, { groupId, placeId, placeName, lat, lng }) {
  const client = createApiClient(token);
  const response = await client.post(`/groups/${groupId}/vote`, {
    placeId,
    placeName,
    lat,
    lng,
  });
  return response.data; // tally entries include voterIds and voterNames
}

export async function getVoteResults(token, groupId) {
  const client = createApiClient(token);
  const response = await client.get(`/groups/${groupId}/vote-results`);
  return response.data; // tally entries include voterIds and voterNames
}

export async function finalizeMeetupPlace(token, { groupId, placeId, placeName, lat, lng, address }) {
  const client = createApiClient(token);
  const response = await client.post(`/groups/${groupId}/finalize`, {
    placeId,
    placeName,
    lat,
    lng,
    address,
  });
  return response.data; // { finalizedPlace }
}
