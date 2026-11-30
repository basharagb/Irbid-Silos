import { createStore, useStore } from './createStore';

export type ToastTone = 'ok' | 'warn' | 'error' | 'info';
export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string;
}

const store = createStore<{ items: Toast[] }>({ items: [] });
let nextId = 1;

export const toast = {
  push(t: Omit<Toast, 'id'>, ttl = 5000) {
    const id = nextId++;
    store.set(s => ({ items: [...s.items.slice(-3), { ...t, id }] }));
    setTimeout(() => toast.dismiss(id), ttl);
  },
  dismiss(id: number) {
    store.set(s => ({ items: s.items.filter(t => t.id !== id) }));
  },
};

export const useToasts = () => useStore(store, s => s.items);
