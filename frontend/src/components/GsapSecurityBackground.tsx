export default function GsapSecurityBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
      style={{
        background:
          'radial-gradient(ellipse 80% 50% at 50% 0%, rgb(var(--ink-rgb, 255 255 255) / 0.03), transparent 70%)',
      }}
    />
  );
}
