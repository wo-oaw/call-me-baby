import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** 독립 프로토타입 미리보기 전용 설정입니다. 기존 프로젝트 설정은 변경하지 않습니다. */
export default defineConfig({
  plugins: [react()],
});
