"use client";

import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import { useEffect, useState } from "react";
import { getFirebaseClient } from "@/lib/firebase/client";

export type AnonymousAuthState = {
  uid: string | null;
  isLoading: boolean;
};

/** Ensures every visitor has a stable anonymous Firebase uid so trip data can be owned and secured. */
export function useAnonymousAuth(): AnonymousAuthState {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const { auth } = getFirebaseClient();

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        setUser(nextUser);
        setIsLoading(false);
        return;
      }
      signInAnonymously(auth).catch(() => setIsLoading(false));
    });

    return unsubscribe;
  }, []);

  return { uid: user?.uid ?? null, isLoading };
}
