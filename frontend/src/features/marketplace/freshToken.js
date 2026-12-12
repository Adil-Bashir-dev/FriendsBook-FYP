import { tokensRefreshed } from '../auth/authSlice';
import { authApi } from '../../services/api';

// Refresh tokens are single-use, so parallel reloads share one refresh call.
let pending = null;

/**
 * Runs call(token). If the access token has expired (401), refreshes it once with this
 * tab's refresh token and retries. A failed refresh rethrows the original 401.
 */
export async function withFreshToken(call, { accessToken, refreshToken, dispatch }) {
  try {
    return await call(accessToken);
  } catch (err) {
    if (err?.status !== 401 || !refreshToken) throw err;
    if (!pending) {
      pending = authApi
        .refresh({ refreshToken })
        .then((tokens) => {
          dispatch(tokensRefreshed({
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
          }));
          return tokens.accessToken;
        })
        .finally(() => {
          pending = null;
        });
    }
    let nextToken;
    try {
      nextToken = await pending;
    } catch {
      throw err;
    }
    return call(nextToken);
  }
}
