import type { DiaryArtwork as DiaryArtworkType } from "../../data/mockDiaries";

type DiaryArtworkProps = {
  variant: DiaryArtworkType;
};

const artworkCopy: Record<DiaryArtworkType, { sky: string; main: string; side: string; label: string }> = {
  family: { sky: "☀", main: "👨‍👩‍👧", side: "🏠", label: "가족과 집을 그린 그림" },
  house: { sky: "☁", main: "🏠", side: "🌷", label: "빨간 지붕 집을 그린 그림" },
  dinosaur: { sky: "☁", main: "🦖", side: "🌋", label: "초록 공룡을 그린 그림" },
  space: { sky: "✦", main: "🚀", side: "🪐", label: "우주 여행을 그린 그림" },
  garden: { sky: "☂", main: "🌻", side: "🐌", label: "비 오는 정원을 그린 그림" },
};

export function DiaryArtwork({ variant }: DiaryArtworkProps) {
  const artwork = artworkCopy[variant];

  return (
    <div className={`diary-artwork diary-artwork-${variant}`} role="img" aria-label={artwork.label}>
      <span className="diary-art-sky" aria-hidden="true">{artwork.sky}</span>
      <span className="diary-art-main" aria-hidden="true">{artwork.main}</span>
      <span className="diary-art-side" aria-hidden="true">{artwork.side}</span>
      <span className="diary-art-grass" aria-hidden="true">〰〰〰〰</span>
    </div>
  );
}
