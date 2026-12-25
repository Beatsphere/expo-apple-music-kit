import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  debugToken,
  getAllRecentlyPlayedTracks,
  getAuthorizationStatus,
  getHeavyRotation,
  getPlaybackState,
  getRecentlyPlayedResources,
  getUserStorefront,
  getUserToken,
  isAppleMusicAppInstalled,
  isAvailable,
  requestAuthorization,
  searchCatalog,
  simplifyTrack,
} from '@beatsphere/expo-apple-music-kit';

// For this example only. A real app fetches the developer token from its server.
const DEVELOPER_TOKEN = process.env.EXPO_PUBLIC_APPLE_DEVELOPER_TOKEN ?? '';

const hideToken = (token?: string) => (token ? `received, ${token.length} characters` : token);

export default function App() {
  const [userToken, setUserToken] = useState('');
  const [output, setOutput] = useState('Tap a button.');

  const actions: Record<string, () => Promise<unknown>> = {
    'Check developer token': async () => {
      const { payload, ...result } = debugToken(DEVELOPER_TOKEN);
      return result;
    },
    'Is available': async () => ({
      available: await isAvailable(),
      appInstalled: await isAppleMusicAppInstalled(),
    }),
    'Authorization status': getAuthorizationStatus,
    'Request authorization': async () => {
      const result = await requestAuthorization(DEVELOPER_TOKEN);
      if (result.userToken) setUserToken(result.userToken);
      return { ...result, userToken: hideToken(result.userToken) };
    },
    'Get user token': async () => {
      const token = await getUserToken(DEVELOPER_TOKEN);
      setUserToken(token);
      return hideToken(token);
    },
    'Playback state': getPlaybackState,
    'Recent tracks, catalog only': async () => {
      const tracks = await getAllRecentlyPlayedTracks(DEVELOPER_TOKEN, userToken);
      return { count: tracks.length, first: tracks.slice(0, 3).map(simplifyTrack) };
    },
    'Recent tracks with library songs': async () => {
      const tracks = await getAllRecentlyPlayedTracks(DEVELOPER_TOKEN, userToken, {
        types: ['songs', 'library-songs'],
      });
      return { count: tracks.length, first: tracks.slice(0, 3).map(simplifyTrack) };
    },
    'Recent albums and playlists': () => getRecentlyPlayedResources(DEVELOPER_TOKEN, userToken, 3),
    'Heavy rotation': () => getHeavyRotation(DEVELOPER_TOKEN, userToken, 3),
    Storefront: () => getUserStorefront(DEVELOPER_TOKEN, userToken, { throwOnError: true }),
    'Search for Daft Punk': () => searchCatalog(DEVELOPER_TOKEN, 'Daft Punk', ['songs'], 'us', 2),
  };

  const run = async (name: string) => {
    setOutput(`${name}...`);
    try {
      setOutput(`${name}\n${JSON.stringify(await actions[name](), null, 2)}`);
    } catch (error: any) {
      setOutput(`${name} failed\n${error.code ?? ''} ${error.status ?? ''} ${error.message}`);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.output}>
        <Text selectable style={styles.text}>
          {output}
        </Text>
      </ScrollView>
      <ScrollView>
        {Object.keys(actions).map((name) => (
          <Pressable key={name} accessibilityRole="button" style={styles.button} onPress={() => run(name)}>
            <Text style={styles.text}>{name}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 64, paddingHorizontal: 16, backgroundColor: '#fff' },
  output: { flex: 1, marginBottom: 16, padding: 12, borderRadius: 8, backgroundColor: '#f2f2f2' },
  button: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: '#ddd' },
  text: { fontSize: 16, color: '#111' },
});
