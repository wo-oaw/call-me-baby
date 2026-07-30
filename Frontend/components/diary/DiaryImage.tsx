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
    return (
      <div
        className={`diary-image-fallback ${className}`.trim()}
        role="img"
        aria-label={`${alt}. 그림이 아직 없습니다.`}
      >
        <span aria-hidden="true">✎</span>
        <strong>그림이 아직 없어요</strong>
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
