// swift-tools-version: 5.9
// Only for running the tests with `swift test`. The app gets this code through AlarmEngineCore.podspec.
import PackageDescription

let package = Package(
  name: "AlarmEngineCore",
  platforms: [.macOS(.v14), .iOS("26.0")],
  targets: [
    .target(name: "AlarmEngineCore", path: "Sources"),
    .testTarget(name: "AlarmEngineCoreTests", dependencies: ["AlarmEngineCore"], path: "Tests"),
  ]
)
