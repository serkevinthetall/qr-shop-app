import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { ProductNativeVideo } from '@/components/products/product-native-video';
import { ProductRibbonBadge } from '@/components/products/product-ribbon';
import { productMediaSlides, type ProductMediaSlide } from '@/lib/product-media';
import type { Product } from '@/types/product';

function clampIndex(index: number, length: number) {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index));
}

function VideoSwipeLayer({ onSwipe }: { onSwipe: (delta: number) => void }) {
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx <= -36) onSwipeRef.current(1);
          else if (gesture.dx >= 36) onSwipeRef.current(-1);
        },
      }),
    [],
  );

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View style={styles.videoSwipeHit} {...pan.panHandlers} />
      <View pointerEvents="none" style={styles.videoControlsGap} />
    </View>
  );
}

function WebProductVideo({
  uri,
  playing,
  onPlayingChange,
}: {
  uri: string;
  playing: boolean;
  onPlayingChange: (next: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    if (playing) void node.play().catch(() => onPlayingChange(false));
    else node.pause();
  }, [playing, onPlayingChange]);

  return createElement('video', {
    ref: videoRef,
    src: uri,
    controls: true,
    playsInline: true,
    preload: 'metadata',
    onPlay: () => onPlayingChange(true),
    onPause: () => onPlayingChange(false),
    onEnded: () => onPlayingChange(false),
    style: {
      width: '100%',
      height: '100%',
      objectFit: 'contain',
      backgroundColor: '#111',
    },
  });
}

export function ProductMediaGallery({
  sku,
  siblings,
  height,
}: {
  sku: Product;
  siblings: Product[];
  height?: number;
}) {
  const slides = useMemo(() => productMediaSlides(sku, siblings), [sku, siblings]);
  const posterUri = slides.find((slide) => slide.type === 'image')?.uri;
  const pagerRef = useRef<ScrollView>(null);
  const mouseDrag = useRef({ active: false, x: 0, y: 0 });
  const [index, setIndex] = useState(0);
  const [frameW, setFrameW] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const safeIndex = clampIndex(index, slides.length);
  const current = slides[safeIndex];

  useEffect(() => {
    setIndex(0);
    setVideoPlaying(false);
    pagerRef.current?.scrollTo({ x: 0, animated: false });
  }, [sku.id]);

  useEffect(() => {
    if (!frameW) return;
    pagerRef.current?.scrollTo({ x: safeIndex * frameW, animated: false });
  }, [frameW]);

  useEffect(() => {
    if (current?.type !== 'video') setVideoPlaying(false);
  }, [current]);

  function scrollToIndex(next: number, animated = true) {
    const target = clampIndex(next, slides.length);
    setIndex(target);
    if (frameW) pagerRef.current?.scrollTo({ x: target * frameW, animated });
  }

  function go(delta: number) {
    if (slides.length < 2) return;
    scrollToIndex(safeIndex + delta);
  }

  function settlePager(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!frameW) return;
    const next = clampIndex(
      Math.round(event.nativeEvent.contentOffset.x / frameW),
      slides.length,
    );
    setIndex(next);
  }

  function renderSlide(slide: ProductMediaSlide, slideIndex: number) {
    const active = slideIndex === safeIndex;
    if (slide.type === 'video') {
      return (
        <View style={styles.slideFill}>
          {active ? (
            Platform.OS === 'web' ? (
              <WebProductVideo
                uri={slide.uri}
                playing={videoPlaying}
                onPlayingChange={setVideoPlaying}
              />
            ) : (
              <ProductNativeVideo uri={slide.uri} playing={videoPlaying} />
            )
          ) : posterUri ? (
            <Image
              source={{ uri: posterUri }}
              style={styles.image}
              contentFit="contain"
              transition={200}
            />
          ) : (
            <View style={styles.videoIdle} />
          )}
          {slides.length > 1 && (!active || !videoPlaying) ? (
            <VideoSwipeLayer onSwipe={go} />
          ) : null}
          {active && !videoPlaying ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Play video"
              onPress={() => setVideoPlaying(true)}
              style={styles.playHit}>
              <View style={styles.playBtn}>
                <MaterialIcons name="play-arrow" size={42} color="#fff" />
              </View>
            </Pressable>
          ) : null}
        </View>
      );
    }
    return (
      <Image
        source={{ uri: slide.uri }}
        style={styles.image}
        contentFit="contain"
        transition={200}
      />
    );
  }

  const frameStyle = height ? { height } : { aspectRatio: 1 as const };
  const webMouseHandlers =
    Platform.OS === 'web' && slides.length > 1
      ? {
          onPointerDown: (event: {
            nativeEvent: { pointerType?: string; clientX: number; clientY: number };
          }) => {
            if (event.nativeEvent.pointerType && event.nativeEvent.pointerType !== 'mouse') return;
            mouseDrag.current = {
              active: true,
              x: event.nativeEvent.clientX,
              y: event.nativeEvent.clientY,
            };
          },
          onPointerUp: (event: {
            nativeEvent: { pointerType?: string; clientX: number; clientY: number };
          }) => {
            if (!mouseDrag.current.active) return;
            mouseDrag.current.active = false;
            const dx = event.nativeEvent.clientX - mouseDrag.current.x;
            const dy = event.nativeEvent.clientY - mouseDrag.current.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
              go(dx < 0 ? 1 : -1);
            }
          },
        }
      : {};

  return (
    <View>
      <View
        style={[styles.hero, frameStyle]}
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.width);
          if (next && next !== frameW) setFrameW(next);
        }}
        {...webMouseHandlers}>
        {frameW > 0 ? (
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            directionalLockEnabled
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={settlePager}
            onScrollEndDrag={settlePager}
            scrollEventThrottle={16}
            style={{ width: frameW, height: '100%' }}>
            {slides.map((slide, slideIndex) => (
              <View
                key={`${slide.type}-${slide.uri}-${slideIndex}`}
                style={{ width: frameW, height: '100%' }}>
                {renderSlide(slide, slideIndex)}
              </View>
            ))}
          </ScrollView>
        ) : current ? (
          renderSlide(current, safeIndex)
        ) : null}
        {sku.ribbon ? <ProductRibbonBadge ribbon={sku.ribbon} /> : null}
        {slides.length > 1 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous"
              onPress={() => go(-1)}
              style={[styles.arrow, styles.arrowLeft]}>
              <MaterialIcons name="chevron-left" size={22} color="#fff" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next"
              onPress={() => go(1)}
              style={[styles.arrow, styles.arrowRight]}>
              <MaterialIcons name="chevron-right" size={22} color="#fff" />
            </Pressable>
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {safeIndex + 1} / {slides.length}
              </Text>
            </View>
          </>
        ) : null}
      </View>
      {slides.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbs}>
          {slides.map((slide, i) => (
            <Pressable
              key={`${slide.type}-${slide.uri}-${i}`}
              onPress={() => scrollToIndex(i)}
              style={[styles.thumb, i === safeIndex ? styles.thumbOn : null]}>
              {slide.type === 'video' ? (
                <View style={styles.videoThumb}>
                  <MaterialIcons name="play-arrow" size={18} color="#fff" />
                  <Text style={styles.videoThumbText}>Video</Text>
                </View>
              ) : (
                <Image source={{ uri: slide.uri }} style={styles.thumbImage} contentFit="contain" />
              )}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    width: '100%',
    backgroundColor: '#eee',
    overflow: 'hidden',
  },
  slideFill: { width: '100%', height: '100%', backgroundColor: '#111' },
  image: { width: '100%', height: '100%' },
  videoIdle: {
    flex: 1,
    backgroundColor: '#111',
  },
  playHit: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -32,
    marginLeft: -32,
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  playBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(15,23,22,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoSwipeHit: { flex: 1 },
  videoControlsGap: { height: 56 },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(15,23,22,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  arrowLeft: { left: 10 },
  arrowRight: { right: 10 },
  counter: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(15,23,22,0.62)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    zIndex: 5,
  },
  counterText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  thumbs: { gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#f8fafc',
  },
  thumbOn: { borderColor: '#0d9488', borderWidth: 2 },
  thumbImage: { width: '100%', height: '100%' },
  videoThumb: {
    flex: 1,
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoThumbText: { color: '#fff', fontSize: 9, fontWeight: '700' },
});
