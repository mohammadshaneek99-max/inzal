Pod::Spec.new do |s|
  s.name           = 'InzalDeviceCheck'
  s.version        = '1.0.0'
  s.summary        = 'Apple DeviceCheck tokens for Inzal device bans'
  s.description    = 'Generates DeviceCheck tokens so the server can flag a device that belongs to a banned scammer.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'DeviceCheck'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
