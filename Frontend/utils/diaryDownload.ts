type DiaryDownloadInput = {
  childName: string;
  diaryDate: string;
  formattedDate: string;
  drawingUrl: string | null;
  storyPages: string[][];
  memoContent: string | null;
};

function createElement<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tagName: K,
  className?: string,
) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  return element;
}

function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("이미지를 읽지 못했어요."));
    reader.readAsDataURL(blob);
  });
}

async function loadImageDataUrl(imageUrl: string | null) {
  if (!imageUrl) return null;

  try {
    const response = await fetch(imageUrl, { credentials: "same-origin" });
    if (!response.ok) return null;
    return await readBlobAsDataUrl(await response.blob());
  } catch {
    return null;
  }
}

function appendHeader(
  document: Document,
  page: HTMLElement,
  childName: string,
  formattedDate: string,
) {
  const header = createElement(document, "header", "saved-diary-header");
  const title = createElement(document, "h1");
  const date = createElement(document, "p");
  title.textContent = `${childName}의 그림일기`;
  date.textContent = formattedDate;
  header.append(title, date);
  page.append(header);
}

export async function downloadDiaryAsHtml(input: DiaryDownloadInput) {
  const imageDataUrl = await loadImageDataUrl(input.drawingUrl);
  const savedDocument = document.implementation.createHTMLDocument(
    `${input.childName}의 그림일기`,
  );
  savedDocument.documentElement.lang = "ko";

  const charset = savedDocument.createElement("meta");
  charset.setAttribute("charset", "UTF-8");
  const viewport = savedDocument.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  savedDocument.head.prepend(charset, viewport);

  const style = savedDocument.createElement("style");
  style.textContent = [
    "*{box-sizing:border-box}",
    "body{margin:0;padding:32px;background:#f7f3ea;color:#403a34;font-family:Pretendard,Arial,sans-serif}",
    ".saved-diary-page{width:min(1120px,100%);min-height:720px;margin:0 auto 28px;padding:42px;border:12px solid #fff1ad;border-radius:38px;background:#fff;box-shadow:0 16px 40px rgba(88,68,37,.1);break-after:page}",
    ".saved-diary-page:last-child{break-after:auto}",
    ".saved-diary-header{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:30px}",
    ".saved-diary-header h1{margin:0;font-size:36px;letter-spacing:-.05em}",
    ".saved-diary-header p{margin:0;color:#81766a;font-size:15px}",
    ".saved-diary-layout{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center}",
    ".saved-diary-drawing{display:grid;place-items:center;min-height:420px;padding:18px;background:#fff;box-shadow:0 10px 24px rgba(70,60,48,.18)}",
    ".saved-diary-drawing img{display:block;width:100%;height:380px;object-fit:contain}",
    ".saved-diary-drawing div{color:#9b805f;font-weight:800}",
    ".saved-diary-grid{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));border-top:2px solid rgba(151,169,196,.46)}",
    ".saved-diary-grid span{aspect-ratio:1;display:grid;place-items:center;border-right:1px solid rgba(164,180,202,.28);border-bottom:2px solid rgba(151,169,196,.42);font-size:20px;line-height:1}",
    ".saved-diary-grid span:nth-child(14n+1){border-left:1px solid rgba(164,180,202,.28)}",
    ".saved-diary-page-number{margin:14px 0 0;color:#8b7a65;font-size:13px;font-weight:800;text-align:right}",
    ".saved-diary-memo{min-height:440px;padding:52px;border-radius:30px;background:#fff8dd;box-shadow:inset 0 0 0 2px rgba(183,151,98,.12)}",
    ".saved-diary-memo h2{margin:0 0 28px;color:#9b805f;font-size:28px}",
    ".saved-diary-memo p{margin:0;white-space:pre-wrap;font-size:18px;line-height:2}",
    "@media(max-width:760px){body{padding:12px}.saved-diary-page{padding:24px;border-width:8px}.saved-diary-header{align-items:flex-start;flex-direction:column}.saved-diary-layout{grid-template-columns:1fr}.saved-diary-grid span{font-size:14px}}",
    "@media print{@page{size:A4 landscape;margin:10mm}body{padding:0;background:#fff}.saved-diary-page{width:100%;min-height:0;margin:0;box-shadow:none}}",
  ].join("");
  savedDocument.head.append(style);

  const main = createElement(savedDocument, "main");
  input.storyPages.forEach((characters, pageIndex) => {
    const page = createElement(savedDocument, "section", "saved-diary-page");
    appendHeader(savedDocument, page, input.childName, input.formattedDate);

    const layout = createElement(savedDocument, "div", "saved-diary-layout");
    const drawing = createElement(savedDocument, "div", "saved-diary-drawing");
    if (imageDataUrl) {
      const image = createElement(savedDocument, "img");
      image.src = imageDataUrl;
      image.alt = `${input.childName}와 함께 만든 그림`;
      drawing.append(image);
    } else {
      const fallback = createElement(savedDocument, "div");
      fallback.textContent = input.drawingUrl
        ? "그림을 파일에 포함하지 못했어요."
        : "저장된 그림이 없어요.";
      drawing.append(fallback);
    }

    const story = createElement(savedDocument, "div");
    const grid = createElement(savedDocument, "div", "saved-diary-grid");
    characters.forEach((character) => {
      const cell = createElement(savedDocument, "span");
      cell.textContent = character === " " ? "\u00a0" : character;
      grid.append(cell);
    });
    story.append(grid);

    if (input.storyPages.length > 1) {
      const pageNumber = createElement(
        savedDocument,
        "p",
        "saved-diary-page-number",
      );
      pageNumber.textContent = `${pageIndex + 1} / ${input.storyPages.length}`;
      story.append(pageNumber);
    }

    layout.append(drawing, story);
    page.append(layout);
    main.append(page);
  });

  if (input.memoContent?.trim()) {
    const memoPage = createElement(savedDocument, "section", "saved-diary-page");
    appendHeader(savedDocument, memoPage, input.childName, input.formattedDate);
    const memo = createElement(savedDocument, "div", "saved-diary-memo");
    const memoTitle = createElement(savedDocument, "h2");
    const memoBody = createElement(savedDocument, "p");
    memoTitle.textContent = "부모님이 남긴 메모";
    memoBody.textContent = input.memoContent;
    memo.append(memoTitle, memoBody);
    memoPage.append(memo);
    main.append(memoPage);
  }

  savedDocument.body.append(main);
  const file = new Blob(
    [`<!doctype html>${savedDocument.documentElement.outerHTML}`],
    { type: "text/html;charset=utf-8" },
  );
  const downloadUrl = URL.createObjectURL(file);
  const link = document.createElement("a");
  const safeChildName = input.childName.replace(/[\\/:*?"<>|]/g, "_");
  link.href = downloadUrl;
  link.download = `${safeChildName}_그림일기_${input.diaryDate}.html`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);

  return {
    imageIncluded: !input.drawingUrl || Boolean(imageDataUrl),
  };
}
