import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import {
  formatVoiceDuration,
  prepareVoicePlayback,
  resolveVoicePlaybackUri,
} from '@/lib/voice-recorder';

type NativePlayer = {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => Promise<void> | void;
  release?: () => void;
  currentTime?: number;
  duration?: number;
  isLoaded?: boolean;
  playing?: boolean;
  volume?: number;
  addListener?: (
    event: string,
    cb: (status: {
      currentTime?: number;
      duration?: number;
      playing?: boolean;
      didJustFinish?: boolean;
    }) => void,
  ) => { remove: () => void };
};

export function VoiceMessage({
  url,
  durationMs,
  mine,
  playLabel,
  pauseLabel,
  playFailedLabel,
}: {
  url: string;
  durationMs?: number | null;
  mine?: boolean;
  playLabel: string;
  pauseLabel: string;
  playFailedLabel?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [totalMs, setTotalMs] = useState(Math.max(0, Number(durationMs) || 0));
  const [failed, setFailed] = useState(false);
  const webAudio = useRef<HTMLAudioElement | null>(null);
  const nativePlayer = useRef<NativePlayer | null>(null);
  const nativeUri = useRef<string | null>(null);
  const nativeSub = useRef<{ remove: () => void } | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ink = mine ? '#ffffff' : '#0f172a';
  const muted = mine ? 'rgba(255,255,255,0.75)' : '#64748b';
  const track = mine ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.12)';
  const fill = mine ? '#ffffff' : '#0f766e';

  const stopTick = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const resetToStart = () => {
    stopTick();
    setPlaying(false);
    setPositionMs(0);
  };

  useEffect(() => {
    return () => {
      stopTick();
      webAudio.current?.pause();
      nativeSub.current?.remove();
      nativePlayer.current?.release?.();
    };
  }, []);

  const startWebTick = (audio: HTMLAudioElement) => {
    stopTick();
    tickRef.current = setInterval(() => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (duration > 0) setTotalMs(Math.round(duration * 1000));
      setPositionMs(Math.round((audio.currentTime || 0) * 1000));
    }, 120);
  };

  const toggle = async () => {
    if (!url || loading) return;
    setFailed(false);
    if (playing) {
      webAudio.current?.pause();
      nativePlayer.current?.pause();
      stopTick();
      setPlaying(false);
      return;
    }
    setLoading(true);
    try {
      const playUri = await resolveVoicePlaybackUri(url);
      if (Platform.OS === 'web') {
        if (!webAudio.current || webAudio.current.src !== playUri) {
          const audio = new Audio(playUri);
          audio.preload = 'auto';
          audio.onended = () => resetToStart();
          audio.onerror = () => {
            resetToStart();
            setFailed(true);
          };
          webAudio.current = audio;
        }
        const audio = webAudio.current;
        await new Promise<void>((resolve, reject) => {
          if (audio.readyState >= 1) {
            resolve();
            return;
          }
          audio.onloadedmetadata = () => resolve();
          audio.onerror = () => reject(new Error('voice load failed'));
        });
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        if (duration > 0) setTotalMs(Math.round(duration * 1000));
        if (!duration || duration < 0.15) {
          throw new Error('empty voice');
        }
        // Always start from the beginning when opening a finished note.
        if (audio.ended || audio.currentTime >= duration - 0.05) {
          audio.currentTime = 0;
        }
        try {
          await audio.play();
        } catch (err) {
          const aborted =
            err instanceof Error &&
            (err.name === 'AbortError' || /interrupted/i.test(err.message));
          if (!aborted || !(audio.ended || audio.currentTime > 0.05)) throw err;
        }
        if (audio.ended) {
          resetToStart();
          return;
        }
        startWebTick(audio);
        setPlaying(true);
        return;
      }

      await prepareVoicePlayback();
      const audio = await import('expo-audio');
      if (!nativePlayer.current || nativeUri.current !== playUri) {
        nativeSub.current?.remove();
        nativePlayer.current?.release?.();
        nativePlayer.current = audio.createAudioPlayer(
          { uri: playUri },
          { downloadFirst: /^https?:/i.test(playUri), updateInterval: 100 },
        ) as NativePlayer;
        nativeUri.current = playUri;
        nativeSub.current = nativePlayer.current.addListener?.(
          'playbackStatusUpdate',
          (status) => {
            if (status.duration) setTotalMs(Math.round(status.duration * 1000));
            if (typeof status.currentTime === 'number') {
              setPositionMs(Math.round(status.currentTime * 1000));
            }
            if (status.didJustFinish) resetToStart();
          },
        ) ?? null;
      }
      const player = nativePlayer.current;
      const started = Date.now();
      const ready = () => player.isLoaded === true || Number(player.duration) > 0;
      while (!ready() && Date.now() - started < 8000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      if (!ready()) throw new Error('voice load failed');
      const duration = Number(player.duration) || (totalMs > 0 ? totalMs / 1000 : 0);
      if (duration > 0 && duration < 0.15) throw new Error('empty voice');
      await player.seekTo(0);
      player.volume = 1;
      const startedPlaying = async () => {
        player.play();
        const began = Date.now();
        while (Date.now() - began < 1200) {
          if (player.playing || Number(player.currentTime) > 0.02) return true;
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return player.playing === true || Number(player.currentTime) > 0.02;
      };
      if (!(await startedPlaying())) {
        await prepareVoicePlayback();
        if (!(await startedPlaying())) throw new Error('voice play failed');
      }
      setPlaying(true);
      stopTick();
      tickRef.current = setInterval(() => {
        if (typeof player.currentTime === 'number') {
          setPositionMs(Math.round(player.currentTime * 1000));
        }
        if (player.duration) setTotalMs(Math.round(player.duration * 1000));
        const durationNow = Number(player.duration) || 0;
        if (
          player.playing === false &&
          durationNow > 0 &&
          Number(player.currentTime) >= durationNow - 0.08
        ) {
          resetToStart();
        }
      }, 120);
    } catch {
      resetToStart();
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const shownMs = playing || positionMs > 0 ? positionMs : totalMs;
  const progress = totalMs > 0 ? Math.min(1, positionMs / totalMs) : 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? pauseLabel : playLabel}
      onPress={() => void toggle()}
      style={{
        minWidth: 168,
        paddingVertical: 2,
        gap: 6,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: mine ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.08)',
          }}>
          <MaterialIcons
            name={loading ? 'hourglass-top' : playing ? 'pause' : 'play-arrow'}
            size={18}
            color={ink}
          />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View
            style={{
              height: 4,
              borderRadius: 2,
              backgroundColor: track,
              overflow: 'hidden',
            }}>
            <View
              style={{
                width: `${Math.round(progress * 100)}%`,
                height: 4,
                backgroundColor: fill,
              }}
            />
          </View>
          <Text style={{ color: muted, fontSize: 12, fontWeight: '700' }}>
            {failed
              ? playFailedLabel || 'Could not play voice message.'
              : formatVoiceDuration(shownMs)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
