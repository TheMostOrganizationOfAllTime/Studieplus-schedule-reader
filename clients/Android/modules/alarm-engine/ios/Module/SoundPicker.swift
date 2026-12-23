import AVFoundation
import SwiftUI

/// iOS keeps its own alarm sounds to itself, so the app brings a few.
struct SoundPicker: View {
  struct Sound: Identifiable {
    let uri: String
    let title: String
    var id: String { uri }
  }

  static let standard = "default"
  private static let sounds = [
    Sound(uri: standard, title: "The iPhone's default alarm"),
    Sound(uri: "sunrise.wav", title: "Sunrise (starts quietly)"),
    Sound(uri: "bells.wav", title: "Bells"),
    Sound(uri: "beeps.wav", title: "Beeps"),
  ]

  @State var selected: String
  let onDone: (Sound?) -> Void
  @State private var player: AVAudioPlayer?

  var body: some View {
    NavigationStack {
      List(Self.sounds) { sound in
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
      .navigationTitle("Alarm sound")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { finish(nil) } }
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { finish(Self.sounds.first { $0.uri == selected }) }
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
