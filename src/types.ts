/**
 * Result of an Apple Music authorization request.
 */
export interface AppleMusicAuthResult {
  authorized: boolean;
  /** Android only. On iOS, call `getUserToken()` after authorization. */
  userToken?: string;
  /**
   * Why authorization failed. On Android this can be 'USER_CANCELLED', 'NO_SUBSCRIPTION',
   * 'SUBSCRIPTION_EXPIRED', 'TOKEN_FETCH_ERROR', 'UNKNOWN' or 'Apple Music app is not installed'.
   */
  error?: string;
}

/**
 * Current playback state of the Music app (iOS 16+).
 */
export interface PlaybackState {
  status: 'playing' | 'paused' | 'stopped' | 'interrupted' | 'unknown' | 'unsupported';
  track: {
    /**
     * Apple Music catalog ID when known, otherwise a library ID. When `artistName` is null this is
     * a queue entry ID, which the Apple Music API does not accept.
     */
    id: string | null;
    name: string | null;
    artistName: string | null;
    albumName: string | null;
    /** Web URL, or null when MusicKit only has artwork that is private to the device. */
    artworkUrl: string | null;
    durationMs: number | null;
  } | null;
}

/**
 * Apple Music track from the REST API.
 */
export interface AppleMusicTrack {
  id: string;
  type: string;
  href: string;
  attributes: {
    name: string;
    artistName: string;
    albumName: string;
    durationInMillis: number;
    artwork?: {
      url: string;
      width: number;
      height: number;
    };
    genreNames?: string[];
    releaseDate?: string;
    isrc?: string;
  };
}

/**
 * Paginated response from the recently played API.
 */
export interface RecentlyPlayedResponse {
  data: AppleMusicTrack[];
  next?: string;
}

export type RecentlyPlayedTrackType = 'songs' | 'library-songs' | 'music-videos' | 'library-music-videos';

export interface RecentlyPlayedOptions {
  /**
   * Kinds of track to return. Without it, Apple returns catalog plays only: pass
   * `['songs', 'library-songs']` to include songs played from the user's library.
   */
  types?: RecentlyPlayedTrackType[];
}

export type CatalogSearchType =
  | 'activities'
  | 'albums'
  | 'apple-curators'
  | 'artists'
  | 'curators'
  | 'music-videos'
  | 'playlists'
  | 'record-labels'
  | 'songs'
  | 'stations';

/**
 * Error from the Apple Music REST API. It is also an `Error`.
 */
export interface AppleMusicError {
  code: string;
  message: string;
  /** 401: the developer token was refused. 403: the user token is missing, expired or revoked. */
  status: number;
  /** Apple's own error code, when the response has one. */
  appleCode?: string;
  /** Apple's short error title, when the response has one. */
  title?: string;
}

/**
 * Simplified track format.
 */
export interface SimplifiedTrack {
  id: string;
  name: string;
  artist: string;
  album: string;
  duration: number;
  artworkUrl: string | undefined;
  genres: string[];
}

/**
 * Authorization status values.
 */
export type AuthorizationStatus = 'authorized' | 'denied' | 'notDetermined' | 'restricted';
