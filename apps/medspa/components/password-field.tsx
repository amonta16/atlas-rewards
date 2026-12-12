"use client";
import { useState, type InputHTMLAttributes } from "react";
import { IcEye, IcEyeOff } from "./icons";

/** A password box with an eye button to show what was typed (CP-298). `className` sets the
 *  spacing around it; the box itself always uses the app's .field look. */
export function PasswordField({ className = "", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <div className={`relative ${className}`}>
      <input {...props} type={show ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field pr-14" />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute right-1.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-sub active:bg-black/5"
      >
        {show ? <IcEyeOff className="h-[22px] w-[22px]" /> : <IcEye className="h-[22px] w-[22px]" />}
      </button>
    </div>
  );
}
