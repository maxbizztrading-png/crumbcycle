import { useEffect, useState } from "react";

/** Judge demo state, kept on this device. Shared by the store and the demo guide. */
const KEY = "crumbcycle.demo";
export interface DemoState { step: number; job?: string }
const EVENT = "crumbcycle-demo";

export function readDemo(): DemoState | null { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } }
export function writeDemo(s: DemoState | null) {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* demo still works for this page */ }
  dispatchEvent(new Event(EVENT));
}
export const demoActive = () => readDemo() !== null;
export const endDemo = () => writeDemo(null);
export function useDemo(): DemoState | null {
  const [s, setS] = useState(readDemo);
  useEffect(() => { const f = () => setS(readDemo()); addEventListener(EVENT, f); addEventListener("storage", f); return () => { removeEventListener(EVENT, f); removeEventListener("storage", f); }; }, []);
  return s;
}
