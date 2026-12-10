// Build-time overrides from CI: the web sub-path for GitHub Pages and the iOS build number.
module.exports = ({ config }) => {
  const out = { ...config };
  if (process.env.EXPO_BASE_URL) {
    out.experiments = { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL };
  }
  if (process.env.IOS_BUILD_NUMBER) {
    out.ios = { ...config.ios, buildNumber: String(process.env.IOS_BUILD_NUMBER) };
  }
  // Google Sign-In needs the reversed iOS client ID registered as a URL scheme.
  const googleIos = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (googleIos) {
    const iosUrlScheme = 'com.googleusercontent.apps.' + googleIos.replace('.apps.googleusercontent.com', '');
    out.plugins = [...(config.plugins ?? []), ['@react-native-google-signin/google-signin', { iosUrlScheme }]];
  }
  return out;
};
