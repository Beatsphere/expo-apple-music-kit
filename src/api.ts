import type {
  AppleMusicError,
  AppleMusicTrack,
  CatalogSearchType,
  RecentlyPlayedOptions,
  RecentlyPlayedResponse,
  SimplifiedTrack,
} from './types';

const APPLE_MUSIC_API_BASE = 'https://api.music.apple.com/v1';
// Apple's maximum per request for recently played tracks.
const RECENT_TRACKS_PAGE = 30;
const MAX_RECENT_TRACKS = 50;

function apiHeaders(developerToken: string, userToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${developerToken}`,
    'Content-Type': 'application/json',
  };
  if (userToken) {
    headers['Music-User-Token'] = userToken;
  }
  return headers;
}

async function apiError(response: Response): Promise<Error & AppleMusicError> {
  const body: any = await response.json().catch(() => null);
  const first = body?.errors?.[0];
  const message = first?.detail || first?.title || `Request failed with status ${response.status}`;
  const error = Object.assign(new Error(message), {
    name: 'AppleMusicError',
    code: 'API_ERROR',
    status: response.status,
    appleCode: first?.code,
    title: first?.title,
  });
  // Error messages are not enumerable by default, which would drop this one from JSON.stringify.
  Object.defineProperty(error, 'message', { value: message, enumerable: true, writable: true, configurable: true });
  return error;
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await apiError(response);
  return response.json();
}

/**
 * Format an Apple Music artwork URL template with desired dimensions.
 * Replaces `{w}` and `{h}` placeholders. The size is rounded, because Apple has no fractional sizes.
 */
export function formatArtworkUrl(url: string | undefined, size: number = 300): string | undefined {
  if (!url) return undefined;
  const pixels = String(Math.round(size));
  return url.replace('{w}', pixels).replace('{h}', pixels);
}

/**
 * Fetch recently played tracks.
 * @param limit Max 30 per request
 * @param offset Pagination offset
 * @param options.types Kinds of track to return. Without it, Apple returns catalog plays only.
 */
export async function getRecentlyPlayedTracks(
  developerToken: string,
  userToken: string,
  limit: number = 10,
  offset: number = 0,
  options: RecentlyPlayedOptions = {}
): Promise<RecentlyPlayedResponse> {
  const types = options.types?.length ? `&types=${options.types.join(',')}` : '';
  const url = `${APPLE_MUSIC_API_BASE}/me/recent/played/tracks?limit=${limit}&offset=${offset}${types}`;
  const response = await fetch(url, { headers: apiHeaders(developerToken, userToken) });
  return handleResponse<RecentlyPlayedResponse>(response);
}

/**
 * Fetch recently played tracks, newest first, up to 50.
 *
 * Rejects if the first request fails. If a later page fails, returns the tracks loaded so far.
 * @param options.types Kinds of track to return. Without it, Apple returns catalog plays only.
 */
export async function getAllRecentlyPlayedTracks(
  developerToken: string,
  userToken: string,
  options: RecentlyPlayedOptions = {}
): Promise<AppleMusicTrack[]> {
  const tracks: AppleMusicTrack[] = [];
  let offset = 0;

  while (tracks.length < MAX_RECENT_TRACKS) {
    const limit = Math.min(RECENT_TRACKS_PAGE, MAX_RECENT_TRACKS - tracks.length);
    let page: RecentlyPlayedResponse;
    try {
      page = await getRecentlyPlayedTracks(developerToken, userToken, limit, offset, options);
    } catch (error) {
      if (tracks.length === 0) throw error;
      break;
    }
    tracks.push(...page.data);

    // Apple can send a full page without `next`, so only a short page ends the list.
    if (page.data.length === 0 || (!page.next && page.data.length < limit)) break;
    offset = Number(/[?&]offset=(\d+)/.exec(page.next ?? '')?.[1] ?? offset + limit);
  }

  return tracks;
}

/**
 * Fetch recently played resources (albums, playlists, stations).
 * @param limit Max 10 per request
 */
export async function getRecentlyPlayedResources(
  developerToken: string,
  userToken: string,
  limit: number = 10
): Promise<any> {
  const url = `${APPLE_MUSIC_API_BASE}/me/recent/played?limit=${limit}`;
  const response = await fetch(url, { headers: apiHeaders(developerToken, userToken) });
  return handleResponse(response);
}

/**
 * Get heavy rotation (most played items).
 * @param limit Max 10 per request
 */
export async function getHeavyRotation(
  developerToken: string,
  userToken: string,
  limit: number = 10
): Promise<any> {
  const url = `${APPLE_MUSIC_API_BASE}/me/history/heavy-rotation?limit=${limit}`;
  const response = await fetch(url, { headers: apiHeaders(developerToken, userToken) });
  return handleResponse(response);
}

/**
 * Search the Apple Music catalog. Needs only a developer token.
 * @param limit 1 to 25 results per type
 */
export async function searchCatalog(
  developerToken: string,
  term: string,
  types: CatalogSearchType[] = ['songs'],
  storefront: string = 'us',
  limit: number = 10
): Promise<any> {
  const typesParam = types.join(',');
  const url = `${APPLE_MUSIC_API_BASE}/catalog/${encodeURIComponent(storefront)}/search?term=${encodeURIComponent(term)}&types=${typesParam}&limit=${limit}`;
  const response = await fetch(url, { headers: apiHeaders(developerToken) });
  return handleResponse(response);
}

/**
 * Get the user's storefront (country/region).
 * Returns 'us' if the request fails, unless `throwOnError` is true.
 */
export async function getUserStorefront(
  developerToken: string,
  userToken: string,
  options: { throwOnError?: boolean } = {}
): Promise<string> {
  try {
    const url = `${APPLE_MUSIC_API_BASE}/me/storefront`;
    const response = await fetch(url, { headers: apiHeaders(developerToken, userToken) });
    const id = (await handleResponse<any>(response)).data?.[0]?.id;
    if (!id) throw new Error('Apple Music returned no storefront');
    return id;
  } catch (error) {
    if (options.throwOnError) throw error;
    return 'us';
  }
}

/**
 * Transform an Apple Music API track into a simplified format.
 */
export function simplifyTrack(track: AppleMusicTrack): SimplifiedTrack {
  // Apple marks attributes as optional, and library tracks can lack an album.
  const attributes: Partial<AppleMusicTrack['attributes']> = track.attributes ?? {};
  return {
    id: track.id,
    name: attributes.name ?? '',
    artist: attributes.artistName ?? '',
    album: attributes.albumName ?? '',
    duration: attributes.durationInMillis ?? 0,
    artworkUrl: formatArtworkUrl(attributes.artwork?.url, 300),
    genres: attributes.genreNames ?? [],
  };
}
