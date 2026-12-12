Pod::Spec.new do |s|
  s.name           = 'InzalTextScan'
  s.version        = '1.0.0'
  s.summary        = 'Reads the text in a photo on the device'
  s.description    = 'Uses Apple Vision to read the text in a listing photo, so a photo that shows a game ID can be refused before it is uploaded.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'UIKit'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
