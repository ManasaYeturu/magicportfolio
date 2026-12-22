import "./styles/tokens.css";
import { createApp } from "./app";
import { useThemeStore } from "./stores/theme";

const { app, router, pinia } = createApp();
useThemeStore(pinia).initTheme();

router.isReady().then(() => {
  app.mount("#app");
});
