type DrawingDownloadInput = {
  childName: string;
  diaryDate: string;
  drawingUrl: string;
};

function loadImage(blob: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const imageUrl = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(imageUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error("그림 파일을 읽지 못했어요."));
    };
    image.src = imageUrl;
  });
}

function createPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error("PNG 파일을 만들지 못했어요."));
    }, "image/png");
  });
}

export async function downloadDiaryDrawingAsPng({
  childName,
  diaryDate,
  drawingUrl,
}: DrawingDownloadInput) {
  const response = await fetch(drawingUrl, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error("그림을 불러오지 못했어요. 다시 시도해 주세요.");
  }

  const image = await loadImage(await response.blob());
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("그림을 저장할 수 없는 브라우저예요.");
  }

  context.drawImage(image, 0, 0);
  const pngBlob = await createPngBlob(canvas);
  const downloadUrl = URL.createObjectURL(pngBlob);
  const link = document.createElement("a");
  const safeChildName = childName.replace(/[\\/:*?"<>|]/g, "_");
  link.href = downloadUrl;
  link.download = `${safeChildName}_함께그린그림_${diaryDate}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
}
