import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { formatVoiceDuration, resolveVoicePlaybackUri } from '@/lib/voice-recorder';

type NativePlayer = {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  release?: () => void;
};

export function VoiceMessage({
  url,
  durationMs,
  mine,
  playLabel,
  pauseLabel,
}: {
  url: string;
  durationMs?: number | null;
  mine?: boolean;
  playLabel: string;
  pauseLabel: string;
}) {
  const [playing, setPlaying] = useState(false);
  const webAudio = useRef<HTMLAudioElement | null>(null);
  const nativePlayer = useRef<NativePlayer | null>(null);
  const ink = mine ? '#ffffff' : '#0f172a';
  const muted = mine ? 'rgba(255,255,255,0.75)' : '#64748b';

  useEffect(() => {
    return () => {
      webAudio.current?.pause();
      nativePlayer.current?.release?.();
    };
  }, []);

  const toggle = async () => {
    if (!url) return;
    if (playing) {
      webAudio.current?.pause();
      nativePlayer.current?.pause();
      setPlaying(false);
      return;
    }
    const playUri = await resolveVoicePlaybackUri(url);
    if (Platform.OS === 'web') {
      if (!webAudio.current || webAudio.current.src !== playUri) {
        const audio = new Audio(playUri);
        audio.onended = () => setPlaying(false);
        webAudio.current = audio;
      }
      await webAudio.current.play();
      setPlaying(true);
      return;
    }
    const audio = await import('expo-audio');
    await audio.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (!nativePlayer.current) {
      nativePlayer.current = audio.createAudioPlayer({ uri: playUri });
    }
    nativePlayer.current.seekTo(0);
    nativePlayer.current.play();
    setPlaying(true);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? pauseLabel : playLabel}
      onPress={() => void toggle()}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minWidth: 148,
        paddingVertical: 2,
      }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: mine ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.08)',
        }}>
        <MaterialIcons name={playing ? 'pause' : 'play-arrow'} size={18} color={ink} />
      </View>
      <Text style={{ color: muted, fontSize: 13, fontWeight: '700' }}>
        {formatVoiceDuration(durationMs)}
      </Text>
    </Pressable>
  );
}
