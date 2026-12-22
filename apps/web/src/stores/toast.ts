import { defineStore } from "pinia";
import { ref } from "vue";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

let nextToastId = 1;

export const useToastStore = defineStore("toast", () => {
  const toasts = ref<ToastItem[]>([]);

  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  function push(kind: ToastKind, message: string, durationMs = 4500): void {
    const id = nextToastId++;
    toasts.value.push({ id, kind, message });

    if (typeof window !== "undefined" && durationMs > 0) {
      window.setTimeout(() => {
        dismiss(id);
      }, durationMs);
    }
  }

  return {
    toasts,
    push,
    dismiss,
  };
});
