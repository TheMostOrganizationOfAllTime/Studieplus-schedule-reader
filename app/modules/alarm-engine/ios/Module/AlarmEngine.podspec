Pod::Spec.new do |s|
  s.name           = 'AlarmEngine'
  s.version        = '1.0.0'
  s.summary        = 'The native half of Studieassistent'
  s.license        = 'GPL-3.0'
  s.author         = 'TheMostOrganizationOfAllTime'
  s.homepage       = 'https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'AlarmEngineCore'
  s.dependency 'Expo'
  s.dependency 'ExpoModulesCore'
  s.source_files   = '*.swift'
  # iOS only finds alarm sounds at the top of the app.
  s.resources      = 'Sounds/*.wav'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
