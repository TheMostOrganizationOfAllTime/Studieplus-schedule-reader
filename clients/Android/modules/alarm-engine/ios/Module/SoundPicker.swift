import AVFoundation
import AlarmEngineCore
import SwiftUI

/// iOS keeps its own alarm sounds to itself, so the app brings a few.
struct SoundPicker: View {
  struct Sound: Identifiable {
    let uri: String
    let title: String
    var id: String { uri }
  }

  static let standard = "default"
  private static let files = [standard, "sunrise.wav", "bells.wav", "beeps.wav"]

  private let texts: Texts
  private let sounds: [Sound]
  private let onDone: (Sound?) -> Void
  @State private var selected: String
  @State private var player: AVAudioPlayer?

  init(selected: String, texts: Texts, onDone: @escaping (Sound?) -> Void) {
    self.texts = texts
    self.onDone = onDone
    sounds = Self.files.map { Sound(uri: $0, title: texts.sounds[$0] ?? $0) }
    _selected = State(initialValue: selected)
  }

  var body: some View {
    NavigationStack {
      List(sounds) { sound in
        Button {
          selected = sound.uri
          play(sound)
        } label: {
          HStack {
            Text(sound.title).foregroundStyle(.primary)
            Spacer()
            if sound.uri == selected { Image(systemName: "checkmark") }
          }
        }
        .accessibilityAddTraits(sound.uri == selected ? .isSelected : [])
      }
      .navigationTitle(texts.alarmSound)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button(texts.cancel) { finish(nil) } }
        ToolbarItem(placement: .confirmationAction) {
          Button(texts.done) { finish(sounds.first { $0.uri == selected }) }
        }
      }
    }
  }

  private func play(_ sound: Sound) {
    player?.stop()
    player = Bundle.main.url(forResource: sound.uri, withExtension: nil)
      .flatMap { try? AVAudioPlayer(contentsOf: $0) }
    try? AVAudioSession.sharedInstance().setCategory(.playback) // also when the phone is on silent
    player?.play()
  }

  private func finish(_ sound: Sound?) {
    player?.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    onDone(sound)
  }
}
