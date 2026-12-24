import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { AppleMusicAuthResult, PlaybackState, AuthorizationStatus } from './types';

interface NativeAppleMusicKit {
  isAvailable(): Promise<boolean>;
  /** Android only. */
  isAppleMusicAppInstalled?(): Promise<boolean>;
  /** Takes a developer token on Android and no arguments on iOS. */
  requestAuthorization(developerToken?: string): Promise<AppleMusicAuthResult>;
  getUserToken(developerToken: string): Promise<string>;
  getAuthorizationStatus(): Promise<AuthorizationStatus>;
  /** iOS only. */
  getPlaybackState?(): Promise<PlaybackState>;
  signOut(): Promise<void>;
}

// null on web, in Expo Go and in builds made before this package was installed.
const native = requireOptionalNativeModule<NativeAppleMusicKit>('ExpoAppleMusicKit');
const ExpoAppleMusicKitModule: any = native;

let warned = false;

function warnIfMissing(): void {
  if (native || warned || Platform.OS === 'web') return;
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  warned = true;
  console.warn(
    'ExpoAppleMusicKit is not in this build. Expo Go is not supported: make a new development build with `npx expo run:ios` or `npx expo run:android`.'
  );
}

/**
 * Check if Apple MusicKit is available on the device.
 * - iOS: true when the native module is in the build. Does not check for a subscription.
 * - Android: true if the Apple Music app is installed
 */
export async function isAvailable(): Promise<boolean> {
  warnIfMissing();
  if (!native) return false;
  return native.isAvailable();
}

/**
 * Check if the Apple Music app is installed (Android only).
 * On iOS, always returns true.
 */
export async function isAppleMusicAppInstalled(): Promise<boolean> {
  warnIfMissing();
  if (!native) return false;
  return native.isAppleMusicAppInstalled?.() ?? true;
}

/**
 * Request authorization to access Apple Music.
 * - iOS: Shows the native MusicKit permission dialog
 * - Android: Opens the Apple Music sign-in screen and returns the user token
 * @param developerToken Your Apple Music developer JWT. Required on Android, ignored on iOS.
 */
export async function requestAuthorization(developerToken?: string): Promise<AppleMusicAuthResult> {
  warnIfMissing();
  if (!native) {
    return { authorized: false, error: 'Native module not available' };
  }
  // The iOS native function takes no arguments and rejects extra ones.
  if (developerToken && Platform.OS === 'android') {
    return native.requestAuthorization(developerToken);
  }
  return native.requestAuthorization();
}

/**
 * Get a Music User Token for Apple Music API requests.
 *
 * Every call asks Apple for a token, and on Android it opens the Apple Music sign-in screen.
 * Store the token, and call this again when the Apple Music API answers 403.
 * @param developerToken Your Apple Music developer JWT token
 * @returns The user token string
 */
export async function getUserToken(developerToken: string): Promise<string> {
  warnIfMissing();
  if (!native) {
    throw new Error('Native module not available');
  }
  return native.getUserToken(developerToken);
}

/**
 * Get the current authorization status.
 * Android has no stored status, so it always returns 'notDetermined'.
 */
export async function getAuthorizationStatus(): Promise<AuthorizationStatus> {
  if (!native) return 'notDetermined';
  return native.getAuthorizationStatus();
}

/**
 * Get the current playback state of the Music app (iOS 16+).
 *
 * Returns `{ status: 'unknown', track: null }` until the user has authorized Apple Music, and
 * `{ status: 'unsupported', track: null }` on Android, web and iOS 15.
 */
export async function getPlaybackState(): Promise<PlaybackState> {
  if (!native?.getPlaybackState) {
    return { status: 'unsupported', track: null };
  }
  return native.getPlaybackState();
}

/**
 * Does nothing: Apple has no sign-out API, and this package stores no token.
 * To sign a user out, delete the user token your app saved.
 */
export async function signOut(): Promise<void> {
  if (!native) return;
  return native.signOut();
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Hermes' atob rejects base64url, and atob alone garbles UTF-8.
function decodeJwtPart(part: string): any {
  const input = part.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  let bits = 0;
  let buffer = 0;
  let encoded = '';
  for (const char of input) {
    const value = BASE64.indexOf(char);
    if (value < 0) throw new Error('Invalid base64url in JWT');
    buffer = ((buffer << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      encoded += '%' + ((buffer >> bits) & 0xff).toString(16).padStart(2, '0');
    }
  }
  return JSON.parse(decodeURIComponent(encoded));
}

// Apple's limit for a developer token: 15777000 seconds, about 6 months.
const MAX_TOKEN_LIFETIME = 15777000;

function developerTokenWarnings(parts: string[], payload: any, now: number): string[] {
  const warnings: string[] = [];
  let header: any = null;
  try {
    header = decodeJwtPart(parts[0]);
  } catch {
    // Reported below.
  }
  if (header?.alg !== 'ES256') warnings.push('Header alg must be ES256');
  if (!header?.kid) warnings.push('Header kid (your key ID) is missing');
  if (!payload?.iss) warnings.push('iss (your team ID) is missing');
  if (typeof payload?.exp !== 'number') {
    warnings.push('exp is missing or not a number');
  } else if (payload.exp > now + MAX_TOKEN_LIFETIME) {
    warnings.push('exp is more than 6 months ahead; it must be in seconds');
  }
  if (!parts[2]) warnings.push('The signature is empty');
  return warnings;
}

/**
 * Debug helper: check a developer token's format and expiration.
 *
 * `valid` only means the token can be read and has not expired. `warnings` lists other reasons
 * Apple would reject it. The signature is not checked.
 */
export function debugToken(token: string): {
  valid: boolean;
  error?: string;
  payload?: any;
  warnings?: string[];
} {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { valid: false, error: 'Invalid JWT format — expected 3 parts' };
    }

    const payload = decodeJwtPart(parts[1]);
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp && payload.exp < now) {
      return { valid: false, error: `Token expired at ${new Date(payload.exp * 1000).toISOString()}`, payload };
    }

    const warnings = developerTokenWarnings(parts, payload, now);
    return warnings.length > 0 ? { valid: true, payload, warnings } : { valid: true, payload };
  } catch (e: any) {
    return { valid: false, error: e.message };
  }
}

export { ExpoAppleMusicKitModule };
