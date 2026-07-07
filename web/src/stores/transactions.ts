import { defineStore } from "pinia";
import { collection, onSnapshot, orderBy, query, where, type Unsubscribe } from "firebase/firestore";
import { db } from "../firebase";
import type { Transaction } from "../types";

interface TransactionsState {
  transactions: Transaction[];
  loading: boolean;
  unsubscribe: Unsubscribe | null;
}

export const useTransactionsStore = defineStore("transactions", {
  state: (): TransactionsState => ({
    transactions: [],
    loading: true,
    unsubscribe: null,
  }),
  actions: {
    subscribe(userId: string): void {
      if (this.unsubscribe) {
        return;
      }
      const q = query(collection(db, "transactions"), where("userId", "==", userId), orderBy("date", "desc"));
      this.loading = true;
      this.unsubscribe = onSnapshot(q, (snap) => {
        this.transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
        this.loading = false;
      });
    },
    unsubscribeAll(): void {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.transactions = [];
      this.loading = true;
    },
  },
});
