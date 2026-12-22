import { defineStore } from "pinia";
import { ref } from "vue";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "mp_theme";

function applyTheme(mode: ThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", mode);
  }
}

export const useThemeStore = defineStore("theme", () => {
  const theme = ref<ThemeMode>("light");

  function initTheme(): void {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      theme.value = saved;
    } else if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      theme.value = "dark";
    }
    applyTheme(theme.value);
  }

  function toggleTheme(): void {
    theme.value = theme.value === "light" ? "dark" : "light";
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, theme.value);
    }
    applyTheme(theme.value);
  }

  return {
    theme,
    initTheme,
    toggleTheme,
  };
});
