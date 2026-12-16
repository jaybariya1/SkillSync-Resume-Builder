import { useContext } from "react";
import { ResumeInfoContext } from "../../context/ResumeInfoContext";
import { Sparkles } from "lucide-react";

export default function GeneratingOverlay() {
  const context = useContext(ResumeInfoContext);
  const isGenerating = Boolean(context?.isGenerating);

  if (!isGenerating) return null;

  return (
    <div
      data-slot="generating-overlay"
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-background/80 p-4 backdrop-blur-sm"
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        aria-busy="true"
        data-slot="generating-overlay-card"
        className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center text-card-foreground shadow-lg sm:max-w-sm sm:p-8"
      >
        {/* Visual loading indicator */}
        <div className="relative flex size-14 shrink-0 items-center justify-center" aria-hidden="true">
          <div className="flex size-14 items-center justify-center rounded-full border border-primary/20 bg-primary-soft text-primary-soft-foreground">
            <Sparkles
              className="size-6 text-primary animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
          </div>
          <div
            className="absolute inset-0 rounded-full border-2 border-primary/20 border-t-primary animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 max-w-full space-y-1">
          <p className="font-heading text-base font-semibold leading-snug text-foreground break-words">
            AI is writing…
          </p>
          <p className="font-sans text-sm leading-relaxed text-muted-foreground break-words">
            Crafting professional content for you
          </p>
        </div>

        {/* Decorative progress dots */}
        <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-2 rounded-full bg-primary/70 animate-bounce motion-reduce:animate-none"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
