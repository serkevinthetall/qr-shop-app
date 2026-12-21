import { createElement, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { ProductNativeVideo } from '@/components/products/product-native-video';
import { ProductRibbonBadge } from '@/components/products/product-ribbon';
import { productMediaSlides } from '@/lib/product-media';
import type { Product } from '@/types/product';

export function ProductMediaGallery({
  sku,
  siblings,
}: {
  sku: Product;
  siblings: Product[];
}) {
  const slides = useMemo(() => productMediaSlides(sku, siblings), [sku, siblings]);
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(index, Math.max(0, slides.length - 1));
  const current = slides[safeIndex];

  useEffect(() => {
    setIndex(0);
  }, [sku.id]);

  return (
    <View>
      <View style={styles.hero}>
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
    aspectRatio: 1,
    backgroundColor: '#eee',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  thumbs: { gap: 8, paddingHorizontal: 16, paddingTop: 8 },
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
  videoThumbText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  videoFallback: {
    flex: 1,
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFallbackText: { color: '#fff', fontWeight: '700' },
});
