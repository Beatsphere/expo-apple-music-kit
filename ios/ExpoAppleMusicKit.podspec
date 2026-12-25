require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'ExpoAppleMusicKit'
  s.version        = package['version']
  s.summary        = 'Apple MusicKit integration for Expo'
  s.description    = 'Native Apple MusicKit module for React Native and Expo apps: authorization, playback state, and user token management.'
  s.author         = 'BeatSphere'
  s.homepage       = 'https://github.com/Beatsphere/expo-apple-music-kit'
  s.license        = 'MIT'
  s.platform       = :ios, '15.0'
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/Beatsphere/expo-apple-music-kit.git', tag: "v#{s.version}" }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "*.swift"
  s.frameworks = 'StoreKit', 'MusicKit'
end
