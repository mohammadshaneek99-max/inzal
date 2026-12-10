import { createElement } from 'react';
import { Linking, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import type { VideoLink } from '../lib/videoLinks';
import { colors, radius } from '../theme';

/** The provider's own player, inline: YouTube 16:9 (or 9:16 for Shorts), TikTok 9:16. */
export function VideoEmbed({ video }: { video: VideoLink }) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(screen, 640) - 32;
  const height = video.vertical ? Math.min(Math.round(width * 16 / 9), 620) : Math.round(width * 9 / 16);
  const frameWidth = video.vertical ? Math.round(height * 9 / 16) : width;
  return (
    <View style={[styles.box, { height }]}>
      {Platform.OS === 'web'
        ? createElement('iframe', {
            src: video.embed, title: 'فيديو المخزن', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
            allowFullScreen: true, style: { border: 0, width: frameWidth, height },
          })
        : (
          <WebView source={{ uri: video.embed }} style={{ width: frameWidth, height, backgroundColor: '#000' }}
            allowsInlineMediaPlayback allowsFullscreenVideo mediaPlaybackRequiresUserAction
            originWhitelist={['https://*']} setSupportMultipleWindows={false} javaScriptEnabled
            // The player stays in place; tapping through to YouTube/TikTok opens their app or the browser.
            onShouldStartLoadWithRequest={(r) => {
              if (r.isTopFrame === false || r.url.startsWith(new URL(video.embed).origin) || r.url.startsWith('about:')) return true;
              Linking.openURL(r.url).catch(() => {});
              return false;
            }} />
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.lineStrong },
});
