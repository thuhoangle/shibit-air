import { useState } from "react";
import { stopPhoneNotices } from "#app/push.ts";

async function signOut(): Promise<boolean> {
  try {
    const { ok, status } = await fetch("/api/session", { method: "DELETE" });
    return ok || status === 401;
  } catch {
    return false;
  }
}

export function SignOut() {
  const [step, setStep] = useState<"idle" | "leaving" | "failed">("idle");
  const leave = async () => {
    if (step === "leaving") return;
    setStep("leaving");
    if (!(await signOut())) {
      setStep("failed");
      return;
    }
    stopPhoneNotices().catch(() => undefined);
    // A new page load is what clears the numbers from memory.
    window.location.replace("/");
  };
  return (
    <div className="sign-out">
      <button type="button" onClick={() => void leave()}>
        Đăng xuất
      </button>
      <output>{step === "failed" && "Chưa đăng xuất được. Thử lại nhé."}</output>
    </div>
  );
}
