const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');
const { loadPackage } = require('./helpers');

const kit = loadPackage();
const realFetch = globalThis.fetch;
let requests;

const json = (status, body) => new Response(JSON.stringify(body), { status });

// Answer each request with the next handler; the last one repeats.
function respond(...handlers) {
  let index = 0;
  globalThis.fetch = async (url, init) => {
    const request = { url: new URL(url), headers: init.headers };
    requests.push(request);
    return handlers[Math.min(index++, handlers.length - 1)](request);
  };
}

const track = (id) => ({ id: String(id), type: 'songs', attributes: { name: `Track ${id}` } });

// A recently played history of `size` tracks, served the way Apple pages it.
const history = (size, { next = true } = {}) => ({ url }) => {
  const limit = Number(url.searchParams.get('limit'));
  const offset = Number(url.searchParams.get('offset'));
  assert.ok(limit >= 1 && limit <= 30, `limit ${limit} is outside Apple's range`);
  const data = Array.from({ length: size }, (_, i) => track(i)).slice(offset, offset + limit);
  const more = offset + limit < size;
  return json(200, {
    data,
    ...(next && more ? { next: `/v1/me/recent/played/tracks?offset=${offset + limit}` } : {}),
  });
};

beforeEach(() => {
  requests = [];
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test('formatArtworkUrl fills in a whole number of pixels', () => {
  const url = 'https://example.com/{w}x{h}bb.jpg';
  assert.equal(kit.formatArtworkUrl(url), 'https://example.com/300x300bb.jpg');
  assert.equal(kit.formatArtworkUrl(url, 262.5), 'https://example.com/263x263bb.jpg');
  assert.equal(kit.formatArtworkUrl(undefined), undefined);
});

test('getRecentlyPlayedTracks sends both tokens and omits types by default', async () => {
  respond(history(3));
  const result = await kit.getRecentlyPlayedTracks('dev', 'user', 5, 1);
  assert.equal(result.data.length, 2);
  const [{ url, headers }] = requests;
  assert.equal(url.pathname, '/v1/me/recent/played/tracks');
  assert.equal(url.search, '?limit=5&offset=1');
  assert.equal(headers.Authorization, 'Bearer dev');
  assert.equal(headers['Music-User-Token'], 'user');
});

test('getRecentlyPlayedTracks can ask for library songs', async () => {
  respond(history(1));
  await kit.getRecentlyPlayedTracks('dev', 'user', 10, 0, { types: ['songs', 'library-songs'] });
  await kit.getRecentlyPlayedTracks('dev', 'user', 10, 0, { types: [] });
  assert.equal(requests[0].url.searchParams.get('types'), 'songs,library-songs');
  assert.equal(requests[1].url.searchParams.has('types'), false);
});

test('getAllRecentlyPlayedTracks returns the newest 50, with or without next links', async () => {
  for (const next of [true, false]) {
    for (const size of [0, 7, 30, 37, 50, 200]) {
      requests = [];
      respond(history(size, { next }));
      const tracks = await kit.getAllRecentlyPlayedTracks('dev', 'user', { types: ['songs'] });
      assert.deepEqual(
        tracks.map((t) => t.id),
        Array.from({ length: Math.min(size, 50) }, (_, i) => String(i))
      );
      assert.ok(requests.length <= 2);
      assert.ok(requests.every(({ url }) => url.searchParams.get('types') === 'songs'));
    }
  }
});

test('getAllRecentlyPlayedTracks follows next after a short page', async () => {
  respond(
    () => json(200, { data: [track(0)], next: '/v1/me/recent/played/tracks?offset=30' }),
    () => json(200, { data: [track(30)] })
  );
  const tracks = await kit.getAllRecentlyPlayedTracks('dev', 'user');
  assert.deepEqual(tracks.map((t) => t.id), ['0', '30']);
  assert.equal(requests[1].url.searchParams.get('offset'), '30');
});

test('getAllRecentlyPlayedTracks rejects when the first page fails', async () => {
  respond(() => json(403, { errors: [{ code: '40300', title: 'Forbidden' }] }));
  await assert.rejects(kit.getAllRecentlyPlayedTracks('dev', 'user'), { status: 403 });
  respond(() => {
    throw new TypeError('Network request failed');
  });
  await assert.rejects(kit.getAllRecentlyPlayedTracks('dev', 'user'), TypeError);
});

test('getAllRecentlyPlayedTracks keeps loaded tracks when a later page fails', async () => {
  respond(history(50), () => json(429, {}));
  assert.equal((await kit.getAllRecentlyPlayedTracks('dev', 'user')).length, 30);
});

test('API errors are Errors with the status and Apple details', async () => {
  respond(() =>
    json(403, { errors: [{ code: '40300', title: 'Forbidden', detail: 'Invalid user token' }] })
  );
  const error = await kit.getHeavyRotation('dev', 'user').catch((e) => e);
  assert.ok(error instanceof Error);
  const expected = {
    name: 'AppleMusicError',
    code: 'API_ERROR',
    message: 'Invalid user token',
    status: 403,
    appleCode: '40300',
    title: 'Forbidden',
  };
  assert.deepEqual(JSON.parse(JSON.stringify(error)), expected);
});

test('API errors without a usable body still report the status', async () => {
  for (const body of ['', 'null', '<html>', '{"errors":[]}']) {
    respond(() => new Response(body, { status: 401 }));
    await assert.rejects(kit.getRecentlyPlayedResources('dev', 'user'), {
      status: 401,
      message: 'Request failed with status 401',
    });
  }
});

test('recent resources and heavy rotation use the documented paths', async () => {
  respond(() => json(200, { data: [] }));
  await kit.getRecentlyPlayedResources('dev', 'user', 5);
  await kit.getHeavyRotation('dev', 'user');
  assert.deepEqual(
    requests.map(({ url }) => url.pathname + url.search),
    ['/v1/me/recent/played?limit=5', '/v1/me/history/heavy-rotation?limit=10']
  );
});

test('searchCatalog encodes its input and needs no user token', async () => {
  respond(() => json(200, { results: {} }));
  await kit.searchCatalog('dev', 'AC/DC & friends', ['songs', 'music-videos'], 'gb', 25);
  const [{ url, headers }] = requests;
  assert.equal(url.pathname, '/v1/catalog/gb/search');
  assert.equal(url.searchParams.get('term'), 'AC/DC & friends');
  assert.equal(url.searchParams.get('types'), 'songs,music-videos');
  assert.equal(url.searchParams.get('limit'), '25');
  assert.equal('Music-User-Token' in headers, false);
});

test("getUserStorefront falls back to 'us' unless asked to throw", async () => {
  respond(() => json(200, { data: [{ id: 'in' }] }));
  assert.equal(await kit.getUserStorefront('dev', 'user'), 'in');

  respond(() => json(403, {}));
  assert.equal(await kit.getUserStorefront('dev', 'user'), 'us');
  await assert.rejects(kit.getUserStorefront('dev', 'user', { throwOnError: true }), { status: 403 });

  respond(() => json(200, { data: [] }));
  assert.equal(await kit.getUserStorefront('dev', 'user'), 'us');
  await assert.rejects(kit.getUserStorefront('dev', 'user', { throwOnError: true }), /no storefront/);
});

test('simplifyTrack maps a full track', () => {
  const attributes = {
    name: 'Song',
    artistName: 'Artist',
    albumName: 'Album',
    durationInMillis: 1000,
    artwork: { url: 'https://example.com/{w}x{h}bb.jpg', width: 1, height: 1 },
    genreNames: ['Pop'],
  };
  assert.deepEqual(kit.simplifyTrack({ id: '1', type: 'songs', href: '', attributes }), {
    id: '1',
    name: 'Song',
    artist: 'Artist',
    album: 'Album',
    duration: 1000,
    artworkUrl: 'https://example.com/300x300bb.jpg',
    genres: ['Pop'],
  });
});

test('simplifyTrack fills in missing attributes', () => {
  assert.deepEqual(kit.simplifyTrack({ id: 'i.1' }), {
    id: 'i.1',
    name: '',
    artist: '',
    album: '',
    duration: 0,
    artworkUrl: undefined,
    genres: [],
  });
});
