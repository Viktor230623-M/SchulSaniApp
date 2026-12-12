Pod::Spec.new do |s|
  s.name           = 'SchoolTranslation'
  s.version        = '1.0.0'
  s.summary        = 'On device German to English translation'
  s.description    = 'Expo bridge to the Apple Translation framework for encrypted school content.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
