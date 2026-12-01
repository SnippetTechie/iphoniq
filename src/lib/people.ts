"use client";

import { useEffect, useState } from "react";

export type Person = { id: string; name: string; role: string };

/** Everyone who can log in (names only), for "who made this sale". Every role can see this list. */
export function usePeople() {
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/staff", { cache: "no-store" })
      .then((r) => r.json())
      .then((p: Person[]) => live && setPeople(p))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return people;
}
