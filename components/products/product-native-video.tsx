import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet } from 'react-native';

export function ProductNativeVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={styles.video}
      nativeControls
      contentFit="contain"
    />
  );
}

const styles = StyleSheet.create({
  video: { width: '100%', height: '100%', backgroundColor: '#111' },
});
