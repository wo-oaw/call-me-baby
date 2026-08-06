// 윈도우에서 카메라/마이크 장치 초기화(getUserMedia)가 다른 앱의 장치 점유 등으로
// 영영 settle되지 않으면 in-flight 가드가 걸린 채 토글 버튼이 영구적으로 죽는다.
// LiveKit 호출에 상한을 두어 finally가 반드시 실행되게 한다.
export const MEDIA_TOGGLE_TIMEOUT_MS = 10_000;

export function withMediaToggleTimeout<T>(
  promise: Promise<T>,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(`${label} did not settle within ${MEDIA_TOGGLE_TIMEOUT_MS}ms`),
      );
    }, MEDIA_TOGGLE_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
