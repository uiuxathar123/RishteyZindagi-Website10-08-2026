"use client";

/**
 * One box per digit. Typing moves forward, Backspace moves back, arrow keys move, and pasting a whole code
 * (or the phone's one-time-code autofill into the first box) fills every box. The value is the plain digit string.
 */
import { cn } from "@/lib/utils";
import { ClipboardEvent, KeyboardEvent, forwardRef, useImperativeHandle, useRef } from "react";

export interface OtpCodeInputHandle {
  focus: () => void;
}

export const OtpCodeInput = forwardRef<
  OtpCodeInputHandle,
  { length: number; value: string; onChange: (v: string) => void; idPrefix: string; invalid?: boolean; describedBy?: string; disabled?: boolean }
>(function OtpCodeInput({ length, value, onChange, idPrefix, invalid, describedBy, disabled }, ref) {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  useImperativeHandle(ref, () => ({ focus: () => boxes.current[Math.min(value.length, length - 1)]?.focus() }), [value.length, length]);

  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function setFrom(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) return;
    const next = (value.slice(0, index) + clean).slice(0, length);
    onChange(next);
    boxes.current[Math.min(next.length, length - 1)]?.focus();
  }

  function onKeyDown(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (digits[i]) onChange(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) {
        onChange(value.slice(0, i - 1) + value.slice(i));
        boxes.current[i - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && i > 0) {
      e.preventDefault();
      boxes.current[i - 1]?.focus();
    } else if (e.key === "ArrowRight" && i < length - 1) {
      e.preventDefault();
      boxes.current[i + 1]?.focus();
    }
  }

  function onPaste(i: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    setFrom(i, e.clipboardData.getData("text"));
  }

  return (
    <div className="flex gap-2 sm:gap-2.5" role="group" aria-label={`${length}-digit verification code`}>
      {digits.map((d, i) => (
        <input
          key={i}
          id={i === 0 ? `${idPrefix}-code` : `${idPrefix}-code-${i}`}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          onChange={(e) => setFrom(Math.min(i, value.length), e.target.value.slice(-length))}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={i === 0 ? length : 1}
          aria-label={`Digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(
            "rz-focus h-14 w-full min-w-0 max-w-[3.25rem] rounded-lg border bg-white text-center font-serif text-2xl font-semibold text-rz-navy caret-rz-maroon transition-colors",
            invalid ? "border-rz-danger" : d ? "border-rz-navy/50" : "border-rz-border",
            "hover:border-rz-maroon/50 focus-visible:border-rz-maroon"
          )}
        />
      ))}
    </div>
  );
});
