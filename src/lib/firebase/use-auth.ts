"use client";

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect, useState } from "react";
import { getFirebaseClient } from "@/lib/firebase/client";

export type AuthState = {
  user: User | null;
  isLoading: boolean;
};

/** Tracks the signed-in Firebase user (Google Sign-In); each user only sees their own trips. */
export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const { auth } = getFirebaseClient();
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setIsLoading(false);
    });
  }, []);

  return { user, isLoading };
}

export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebaseClient();
  await signInWithPopup(auth, new GoogleAuthProvider());
}

export async function signOutUser(): Promise<void> {
  const { auth } = getFirebaseClient();
  await signOut(auth);
}
