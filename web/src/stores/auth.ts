import { defineStore } from "pinia";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "../firebase";

interface AuthState {
  user: User | null;
  initialized: boolean;
  readyPromise: Promise<void> | null;
}

export const useAuthStore = defineStore("auth", {
  state: (): AuthState => ({
    user: null,
    initialized: false,
    readyPromise: null,
  }),
  actions: {
    ready(): Promise<void> {
      if (!this.readyPromise) {
        this.readyPromise = new Promise((resolve) => {
          onAuthStateChanged(auth, (user) => {
            this.user = user;
            this.initialized = true;
            resolve();
          });
        });
      }
      return this.readyPromise;
    },
    async signInWithEmail(email: string, password: string) {
      await signInWithEmailAndPassword(auth, email, password);
    },
    async signUpWithEmail(email: string, password: string) {
      await createUserWithEmailAndPassword(auth, email, password);
    },
    async signInWithGoogle() {
      await signInWithPopup(auth, new GoogleAuthProvider());
    },
    async signOut() {
      await signOut(auth);
    },
  },
});
