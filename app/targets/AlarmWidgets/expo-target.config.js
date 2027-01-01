/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "widget",
  name: "AlarmWidgets",
  displayName: "Studieassistent",
  bundleIdentifier: ".widgets",
  deploymentTarget: "26.0",
  frameworks: ["AlarmKit", "AppIntents"],
  colors: { $accent: "#2c6a93", $widgetBackground: "#ffffff" },
  entitlements: {
    "com.apple.security.application-groups": config.ios.entitlements["com.apple.security.application-groups"],
  },
});
