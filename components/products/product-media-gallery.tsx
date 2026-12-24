import { createElement, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { ProductNativeVideo } from '@/components/products/product-native-video';
import { ProductRibbonBadge } from '@/components/products/product-ribbon';
import { productMediaSlides } from '@/lib/product-media';
import type { Product } from '@/types/product';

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
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(index, Math.max(0, slides.length - 1));
  const current = slides[safeIndex];

  useEffect(() => {
    setIndex(0);
  }, [sku.id]);

  function go(delta: number) {
    if (slides.length < 2) return;
    setIndex((prev) => {
      const next = prev + delta;
      if (next < 0) return slides.length - 1;
      if (next >= slides.length) return 0;
      return next;
    });
  }

  const frameStyle = height ? { height } : { aspectRatio: 1 as const };

  return (
    <View>
      <View style={[styles.hero, frameStyle]}>
        {current?.type === 'video' ? (
          Platform.OS === 'web' ? (
            createElement('video', {
              src: current.uri,
              controls: true,
              playsInline: true,
              preload: 'metadata',
              style: { width: '100%', height: '100%', backgroundColor: '#111' },
            })
          ) : (
            <ProductNativeVideo uri={current.uri} />
          )
        ) : (
          <Image
            source={{ uri: current?.uri }}
            style={styles.image}
            contentFit="cover"
            transition={200}
          />
        )}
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
              onPress={() => setIndex(i)}
              style={[styles.thumb, i === safeIndex ? styles.thumbOn : null]}>
              {slide.type === 'video' ? (
                <View style={styles.videoThumb}>
                  <MaterialIcons name="play-arrow" size={18} color="#fff" />
                  <Text style={styles.videoThumbText}>Video</Text>
                </View>
              ) : (
                <Image source={{ uri: slide.uri }} style={styles.thumbImage} contentFit="cover" />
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
  image: { width: '100%', height: '100%' },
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
    zIndex: 3,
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
    zIndex: 3,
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
