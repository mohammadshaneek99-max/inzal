// Build-time overrides from CI: the web sub-path for GitHub Pages and the iOS build number.
module.exports = ({ config }) => {
  const out = { ...config };
  if (process.env.EXPO_BASE_URL) {
    out.experiments = { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL };
  }
  if (process.env.IOS_BUILD_NUMBER) {
    out.ios = { ...config.ios, buildNumber: String(process.env.IOS_BUILD_NUMBER) };
  }
  return out;
};
