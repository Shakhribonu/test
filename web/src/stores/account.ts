import { defineStore } from "pinia";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { useAuthStore } from "./auth";

interface AccountState {
  linkedUserId: string | null;
  checked: boolean;
  linking: boolean;
  linkError: string;
}

export const useAccountStore = defineStore("account", {
  state: (): AccountState => ({
    linkedUserId: null,
    checked: false,
    linking: false,
    linkError: "",
  }),
  actions: {
    async checkLink(): Promise<void> {
      const authStore = useAuthStore();
      const uid = authStore.user?.uid;
      if (!uid) {
        this.linkedUserId = null;
        this.checked = true;
        return;
      }

      const snap = await getDocs(
        query(collection(db, "users"), where("firebaseUid", "==", uid), limit(1))
      );
      this.linkedUserId = snap.empty ? null : snap.docs[0].id;
      this.checked = true;
    },

    async linkAccount(code: string): Promise<void> {
      this.linking = true;
      this.linkError = "";
      try {
        const call = httpsCallable<{ code: string }, { success: true }>(functions, "linkTelegramAccount");
        await call({ code });
        await this.checkLink();
      } catch (err) {
        this.linkError = err instanceof Error ? err.message : "Failed to link account.";
      } finally {
        this.linking = false;
      }
    },
  },
});
