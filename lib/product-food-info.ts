export type ProductInfoSection = {
  title: string;
  body: string;
};

export type ProductFoodInfo = {
  enabled: boolean;
  kind?: 'food' | 'custom';
  ingredientsEn?: string;
  ingredientsMy?: string;
  allergen?: string;
  nutritionServing?: string;
  nutritionEnergy?: string;
  nutritionFat?: string;
  nutritionSodium?: string;
  storage?: string;
  sections?: ProductInfoSection[];
};

export function parseProductFoodInfo(raw: unknown): ProductFoodInfo | undefined {
  let value = raw;
  if (typeof value === 'string' && value.trim()) {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const o = value as Record<string, unknown>;
  if (o.enabled !== true) return undefined;
  const sections = Array.isArray(o.sections)
    ? o.sections
        .slice(0, 12)
        .map((row) => {
          if (!row || typeof row !== 'object') return null;
          const r = row as Record<string, unknown>;
          const title = String(r.title ?? '').trim();
          const body = String(r.body ?? '').trim();
          if (!title && !body) return null;
          return { title, body };
        })
        .filter(Boolean) as ProductInfoSection[]
    : [];
  const kind =
    o.kind === 'custom' || (sections.length > 0 && o.kind !== 'food')
      ? 'custom'
      : 'food';
  if (kind === 'custom') {
    return sections.length ? { enabled: true, kind: 'custom', sections } : undefined;
  }
  const info: ProductFoodInfo = {
    enabled: true,
    kind: 'food',
    ingredientsEn: String(o.ingredientsEn ?? '').trim() || undefined,
    ingredientsMy: String(o.ingredientsMy ?? '').trim() || undefined,
    allergen: String(o.allergen ?? '').trim() || undefined,
    nutritionServing: String(o.nutritionServing ?? '').trim() || undefined,
    nutritionEnergy: String(o.nutritionEnergy ?? '').trim() || undefined,
    nutritionFat: String(o.nutritionFat ?? '').trim() || undefined,
    nutritionSodium: String(o.nutritionSodium ?? '').trim() || undefined,
    storage: String(o.storage ?? '').trim() || undefined,
  };
  const hasContent =
    info.ingredientsEn ||
    info.ingredientsMy ||
    info.allergen ||
    info.nutritionServing ||
    info.nutritionEnergy ||
    info.nutritionFat ||
    info.nutritionSodium ||
    info.storage;
  return hasContent ? info : undefined;
}
