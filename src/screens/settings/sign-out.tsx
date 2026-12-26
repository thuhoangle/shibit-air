import { useState } from "react";
import { signOut } from "#app/sign-out.ts";

export function SignOut() {
  const [step, setStep] = useState<"idle" | "leaving" | "failed">("idle");
  const leave = async () => {
    if (step === "leaving") return;
    setStep("leaving");
    if (!(await signOut())) setStep("failed");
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
