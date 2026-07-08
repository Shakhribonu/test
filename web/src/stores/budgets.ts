import { defineStore } from "pinia";
import { doc, onSnapshot, setDoc, type Unsubscribe } from "firebase/firestore";
import { db } from "../firebase";

export type BudgetLimits = Record<string, number>;

interface BudgetsState {
  limits: BudgetLimits;
  loading: boolean;
  unsubscribe: Unsubscribe | null;
  userId: string | null;
}

export const useBudgetsStore = defineStore("budgets", {
  state: (): BudgetsState => ({
    limits: {},
    loading: true,
    unsubscribe: null,
    userId: null,
  }),
  actions: {
    subscribe(userId: string): void {
      if (this.unsubscribe) {
        return;
      }
      this.userId = userId;
      this.loading = true;
      this.unsubscribe = onSnapshot(doc(db, "budgets", userId), (snap) => {
        this.limits = (snap.data()?.limits as BudgetLimits) ?? {};
        this.loading = false;
      });
    },
    unsubscribeAll(): void {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.limits = {};
      this.loading = true;
      this.userId = null;
    },
    async setLimits(limits: BudgetLimits): Promise<void> {
      if (!this.userId) {
        return;
      }
      await setDoc(doc(db, "budgets", this.userId), { limits, updatedAt: new Date() }, { merge: true });
    },
  },
});
