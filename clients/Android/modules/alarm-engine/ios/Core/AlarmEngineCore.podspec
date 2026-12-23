# The part of the engine that the app and its widgets share.
Pod::Spec.new do |s|
  s.name           = 'AlarmEngineCore'
  s.version        = '1.0.0'
  s.summary        = 'Alarms, notifications and widget state'
  s.license        = 'GPL-3.0'
  s.author         = 'TheMostOrganizationOfAllTime'
  s.homepage       = 'https://github.com/TheMostOrganizationOfAllTime/Studieplus-schedule-reader'
  s.platforms      = { :ios => '26.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.source_files   = 'Sources/**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'APPLICATION_EXTENSION_API_ONLY' => 'YES' }
end
