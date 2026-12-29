import { useEffect, useRef, useState } from "react";

/** Opens a dialog from the bottom, and closes it once it has moved out. */
export function useSheet() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const sheet = dialog.current;
    if (!isLeaving || !sheet) return;
    const wayOut = sheet.getAnimations().map(({ finished }) => finished);
    void Promise.allSettled(wayOut).then(() => sheet.close());
  }, [isLeaving]);
  return { dialog, isLeaving, leave: () => setIsLeaving(true) };
}
