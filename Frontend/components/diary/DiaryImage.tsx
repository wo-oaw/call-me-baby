import { useEffect, useState } from "react";

type DiaryImageProps = {
  alt: string;
  className?: string;
  src: string | null;
};

export function DiaryImage({
  alt,
  className = "",
  src,
}: DiaryImageProps) {
  const [hasError, setHasError] = useState(false);
  const imageUrl = src?.trim() ?? "";

  useEffect(() => {
    setHasError(false);
  }, [imageUrl]);

  if (!imageUrl || hasError) {
    const fallbackMessage = hasError
      ? "그림을 불러오지 못했어요"
      : "저장된 그림이 없어요";

    return (
      <div
        className={`diary-image-fallback ${className}`.trim()}
        role="img"
        aria-label={`${alt}. ${fallbackMessage}.`}
      >
        <span aria-hidden="true">✎</span>
        <strong>{fallbackMessage}</strong>
      </div>
    );
  }

  return (
    <img
      alt={alt}
      className={`diary-saved-image ${className}`.trim()}
      loading="lazy"
      onError={() => setHasError(true)}
      src={imageUrl}
    />
  );
}
