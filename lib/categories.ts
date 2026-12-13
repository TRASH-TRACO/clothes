export const CATEGORIES = ["hat", "outer", "top", "bottom", "shoes", "acc"] as const;

export type Category = (typeof CATEGORIES)[number];

/**
 * 그 부위가 안 맞을 때 뭐라고 하는지.
 * 기장은 길다/짧다, 품은 크다/작다. 어깨가 "길다" 고는 안 한다.
 */
export type FitAxis = "length" | "girth";

export type MeasurementField = {
  key: string;
  label: string;
  unit: "cm" | "mm";
  placeholder?: string;
  /** 어디서 어디까지 재는지. 헷갈리는 칸에만 적는다 */
  hint?: string;
  /** 기본은 품(크다/작다) */
  axis?: FitAxis;
};

type CategoryMeta = {
  label: string;
  en: string;
  /** 코디 보드에서의 노출 순서 (위 → 아래) */
  order: number;
  measurements: MeasurementField[];
  /** 세분류. 고르지 않아도 되고, 값은 이 목록의 글자 그대로 저장한다 */
  kinds: readonly string[];
};

const cm = (
  key: string,
  label: string,
  placeholder?: string,
  hint?: string,
  axis: FitAxis = "girth",
): MeasurementField => ({
  key,
  label,
  unit: "cm",
  placeholder,
  hint,
  axis,
});

/** 기장 계열 (길다/짧다) */
const len = (key: string, label: string, placeholder?: string, hint?: string) =>
  cm(key, label, placeholder, hint, "length");

/**
 * 소매는 재는 곳이 둘이다. 브랜드 실측표도 보통 둘 다 준다.
 * 하나만 적어 두면 나중에 다른 옷과 견줄 때 어느 쪽이었는지 알 수 없다.
 */
const sleeveOuter = (placeholder: string) =>
  len("sleeve", "소매 (어깨선)", placeholder, "어깨 끝에서 소매 끝까지");
const sleeveInner = (placeholder: string) =>
  len("sleeve_inner", "소매 (겨드랑이)", placeholder, "겨드랑이에서 소매 끝까지");

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  hat: {
    label: "모자",
    en: "Headwear",
    order: 0,
    measurements: [
      cm("head", "머리둘레", "58"),
      len("brim", "챙 길이", "7"),
      len("height", "높이", "12"),
    ],
    kinds: ["볼캡", "스냅백", "비니", "버킷햇", "페도라", "바이저", "베레모"],
  },
  outer: {
    label: "아우터",
    en: "Outerwear",
    order: 1,
    measurements: [
      cm("shoulder", "어깨", "48"),
      cm("chest", "가슴", "56"),
      len("length", "총장", "70"),
      sleeveOuter("62"),
      sleeveInner("48"),
    ],
    kinds: ["코트", "패딩", "자켓", "블레이저", "가디건", "바람막이", "후드집업", "무스탕", "조끼"],
  },
  top: {
    label: "상의",
    en: "Tops",
    order: 2,
    measurements: [
      cm("shoulder", "어깨", "45"),
      cm("chest", "가슴", "52"),
      len("length", "총장", "68"),
      sleeveOuter("22"),
      sleeveInner("12"),
    ],
    kinds: [
      "반팔 티셔츠",
      "긴팔 티셔츠",
      "민소매",
      "셔츠",
      "블라우스",
      "맨투맨",
      "후드티",
      "니트",
      "폴로",
      "카라티",
    ],
  },
  bottom: {
    label: "하의",
    en: "Bottoms",
    order: 3,
    measurements: [
      cm("waist", "허리", "40"),
      cm("hip", "엉덩이", "54"),
      cm("thigh", "허벅지", "32"),
      len("rise", "밑위", "28"),
      len("length", "총장", "100"),
      cm("hem", "밑단", "18"),
    ],
    kinds: ["청바지", "슬랙스", "치노", "반바지", "조거", "트레이닝", "카고", "레깅스", "스커트"],
  },
  shoes: {
    label: "신발",
    en: "Shoes",
    order: 4,
    measurements: [
      { key: "size", label: "사이즈", unit: "mm", placeholder: "270", axis: "length" as const },
      cm("width", "발볼", "10"),
    ],
    kinds: ["운동화", "스니커즈", "러닝화", "구두", "로퍼", "부츠", "샌들", "슬리퍼", "쪼리"],
  },
  acc: {
    label: "액세서리",
    en: "Accessories",
    order: 5,
    measurements: [len("length", "길이", "40"), cm("width", "너비", "3")],
    kinds: [
      "가방",
      "벨트",
      "시계",
      "목걸이",
      "반지",
      "팔찌",
      "안경",
      "선글라스",
      "스카프",
      "머플러",
      "장갑",
      "양말",
    ],
  },
};

/** 코디 보드 슬롯 순서 */
export const SLOT_ORDER: Category[] = [...CATEGORIES].sort(
  (a, b) => CATEGORY_META[a].order - CATEGORY_META[b].order,
);

/**
 * 분류 순서로 세우는 비교자 (모자 → 아우터 → 상의 → 하의 → 신발 → 액세서리).
 *
 * 고르는 칸들이 이름순(가나다·ABC)으로 서 있었다. 옷장은 분류로 기억하는데
 * 목록만 글자순이라, 신발을 찾으려고 목록 전체를 훑어야 했다.
 *
 * 같은 분류 안에서는 **받은 순서를 그대로 둔다** — Array.prototype.sort 는
 * 안정적이라, 부르는 쪽이 정한 순서(보통 최근에 더한 순)가 유지된다.
 */
export function byCategory(one: { category: Category }, other: { category: Category }) {
  return CATEGORY_META[one.category].order - CATEGORY_META[other.category].order;
}

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

export function categoryLabel(category: Category) {
  return CATEGORY_META[category].label;
}

/** 그 카테고리에서 고를 수 있는 세분류 */
export function kindsOf(category: Category) {
  return CATEGORY_META[category].kinds;
}

/** 저장된 세분류가 그 카테고리의 목록에 있는 값인지 */
export function isKindOf(category: Category, value: unknown): value is string {
  return typeof value === "string" && CATEGORY_META[category].kinds.includes(value);
}

export function measurementFields(category: Category) {
  return CATEGORY_META[category].measurements;
}

/** measurements jsonb를 "어깨 45 · 가슴 52" 형태로 */
export function formatMeasurements(category: Category, values: Record<string, number> | null) {
  if (!values) return "";
  return measurementFields(category)
    .filter((field) => typeof values[field.key] === "number")
    .map((field) => `${field.label} ${values[field.key]}${field.unit}`)
    .join(" · ");
}

/** 그 부위가 기장 계열인지 (길다/짧다) 품 계열인지 (크다/작다) */
export function fitAxisOf(field: MeasurementField): FitAxis {
  return field.axis ?? "girth";
}
