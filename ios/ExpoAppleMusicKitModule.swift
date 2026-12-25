import ExpoModulesCore
import Foundation
import MusicKit
import StoreKit

public class ExpoAppleMusicKitModule: Module {
    public func definition() -> ModuleDefinition {
        Name("ExpoAppleMusicKit")

        AsyncFunction("isAvailable") { () -> Bool in
            true
        }

        // Keep this without arguments: Expo SDK 51-54 count an optional argument before a Promise as required.
        AsyncFunction("requestAuthorization") { (promise: Promise) in
            // iOS terminates the app if access is requested without this key.
            guard Bundle.main.object(forInfoDictionaryKey: "NSAppleMusicUsageDescription") != nil else {
                promise.reject(
                    "E_MISSING_USAGE_DESCRIPTION",
                    "NSAppleMusicUsageDescription is missing from Info.plist. Add the @beatsphere/expo-apple-music-kit config plugin and run prebuild, or add the key yourself."
                )
                return
            }

            Task {
                switch await MusicAuthorization.request() {
                case .authorized:
                    promise.resolve(["authorized": true])
                case .denied:
                    promise.resolve(["authorized": false, "error": "User denied access to Apple Music"])
                case .notDetermined:
                    promise.resolve(["authorized": false, "error": "Authorization not determined"])
                case .restricted:
                    promise.resolve(["authorized": false, "error": "Apple Music access is restricted"])
                @unknown default:
                    promise.resolve(["authorized": false, "error": "Unknown authorization status"])
                }
            }
        }

        AsyncFunction("getUserToken") { (developerToken: String, promise: Promise) in
            SKCloudServiceController().requestUserToken(forDeveloperToken: developerToken) { userToken, error in
                if let userToken = userToken {
                    promise.resolve(userToken)
                    return
                }

                // The localized text alone doesn't tell a denied permission from a network failure.
                let reason = (error as NSError?).map { " (\($0.domain) \($0.code))" } ?? ""
                promise.reject(
                    "USER_TOKEN_ERROR",
                    (error?.localizedDescription ?? "Failed to get user token") + reason
                )
            }
        }

        AsyncFunction("getAuthorizationStatus") { () -> String in
            switch MusicAuthorization.currentStatus {
            case .authorized:
                return "authorized"
            case .denied:
                return "denied"
            case .notDetermined:
                return "notDetermined"
            case .restricted:
                return "restricted"
            @unknown default:
                return "notDetermined"
            }
        }

        // SystemMusicPlayer must be used on the main thread.
        AsyncFunction("getPlaybackState") { () -> [String: Any?] in
            guard #available(iOS 16.0, *) else {
                return ["status": "unsupported", "track": nil]
            }

            // Without access MusicKit reports "stopped", which looks like nothing is playing.
            guard MusicAuthorization.currentStatus == .authorized else {
                return ["status": "unknown", "track": nil]
            }

            let player = SystemMusicPlayer.shared
            return [
                "status": statusName(player.state.playbackStatus),
                "track": player.queue.currentEntry.map(trackInfo)
            ]
        }
        .runOnQueue(.main)

        // MusicKit has no API to revoke access, and this module stores nothing.
        AsyncFunction("signOut") { () -> Void in
        }
    }
}

// AudioToolbox also has a MusicPlayer type, so the module name is needed.
private func statusName(_ status: MusicKit.MusicPlayer.PlaybackStatus) -> String {
    switch status {
    case .playing, .seekingForward, .seekingBackward:
        return "playing"
    case .paused:
        return "paused"
    case .stopped:
        return "stopped"
    case .interrupted:
        return "interrupted"
    @unknown default:
        return "unknown"
    }
}

private func trackInfo(_ entry: MusicKit.MusicPlayer.Queue.Entry) -> [String: Any?] {
    switch entry.item {
    case .song(let song):
        return track(
            id: song.id.rawValue,
            name: song.title,
            artist: song.artistName,
            album: song.albumTitle,
            artwork: song.artwork ?? entry.artwork,
            duration: song.duration
        )
    case .musicVideo(let video):
        return track(
            id: video.id.rawValue,
            name: video.title,
            artist: video.artistName,
            album: video.albumTitle,
            artwork: video.artwork ?? entry.artwork,
            duration: video.duration
        )
    default:
        return track(
            id: entry.id,
            name: entry.title,
            artist: nil,
            album: nil,
            artwork: entry.artwork,
            duration: nil
        )
    }
}

private func track(
    id: String,
    name: String,
    artist: String?,
    album: String?,
    artwork: Artwork?,
    duration: TimeInterval?
) -> [String: Any?] {
    // Library artwork can use a private musicKit:// URL that JavaScript can't load.
    let url = artwork?.url(width: 300, height: 300)
    let isWebUrl = url?.scheme == "https" || url?.scheme == "http"

    // One literal, so a nil value reaches JavaScript as null instead of a missing key.
    return [
        "id": id,
        "name": name,
        "artistName": artist,
        "albumName": album,
        "artworkUrl": isWebUrl ? url?.absoluteString : nil,
        "durationMs": duration.flatMap { $0.isFinite && $0 > 0 ? Int(($0 * 1000).rounded()) : nil }
    ]
}
