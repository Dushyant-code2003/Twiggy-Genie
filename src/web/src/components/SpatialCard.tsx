import React, { useRef, useState } from 'react';

interface SpatialCardProps {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
  strong?: boolean;
}

/** Light frosted-glass visionOS spatial surface with subtle 3D pointer parallax & rim sheen. */
export const SpatialCard: React.FC<SpatialCardProps> = ({
  children,
  className = '',
  intensity = 3.5,
  strong = false,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState('perspective(1100px) rotateX(0deg) rotateY(0deg)');
  const [sheen, setSheen] = useState({ x: 50, y: 0, active: false });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!ref.current || intensity <= 0) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * intensity;
    const ry = (px - 0.5) * intensity;
    setTransform(`perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`);
    setSheen({ x: px * 100, y: py * 100, active: true });
  };

  const handleLeave = () => {
    setTransform('perspective(1100px) rotateX(0deg) rotateY(0deg)');
    setSheen((s) => ({ ...s, active: false }));
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{ transform }}
      className={`relative overflow-hidden rounded-[26px] spatial-tilt ${
        strong ? 'glass-panel-strong' : 'glass-panel'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: sheen.active ? 0.45 : 0,
          background: `radial-gradient(360px circle at ${sheen.x}% ${sheen.y}%, rgba(255,255,255,0.75), transparent 65%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
