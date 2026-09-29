// Ilustrações da página 404 (app/not-found.tsx). Cores vêm dos tokens do tema
// (fill-primary, stroke-secondary...) para acompanhar o globals.css.

const GAUGE = { cx: 60, cy: 104, r: 26 };

// Ponto no arco do medidor; ângulo em graus, 0° = direita, sentido anti-horário.
function gaugePoint(angle: number, radius: number) {
  const rad = (angle * Math.PI) / 180;
  return {
    x: GAUGE.cx + radius * Math.cos(rad),
    y: GAUGE.cy - radius * Math.sin(rad),
  };
}

const TICK_ANGLES = [160, 125, 90, 55, 20];

export function FuelGaugeDrop({ className }: { className?: string }) {
  const arcStart = gaugePoint(200, GAUGE.r);
  const arcEnd = gaugePoint(-20, GAUGE.r);
  const needleTip = gaugePoint(192, 20);

  return (
    <svg
      viewBox="0 0 120 204"
      aria-hidden="true"
      className={className}
    >
      {/* Gota */}
      <path
        d="M60 4 C60 4 8 64 8 98 A52 52 0 0 0 112 98 C112 64 60 4 60 4 Z"
        className="fill-primary"
      />
      <circle cx="60" cy="98" r="38" className="fill-background" />

      {/* Medidor */}
      <path
        d={`M${arcStart.x} ${arcStart.y} A${GAUGE.r} ${GAUGE.r} 0 1 1 ${arcEnd.x} ${arcEnd.y}`}
        className="fill-none stroke-secondary"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {TICK_ANGLES.map((angle) => {
        const inner = gaugePoint(angle, 19);
        const outer = gaugePoint(angle, 24);
        return (
          <line
            key={angle}
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            className="stroke-secondary"
            strokeWidth="2"
            strokeLinecap="round"
          />
        );
      })}
      <line
        x1={GAUGE.cx}
        y1={GAUGE.cy}
        x2={needleTip.x}
        y2={needleTip.y}
        className="stroke-secondary"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx={GAUGE.cx} cy={GAUGE.cy} r="5" className="fill-secondary" />
      <text
        x="40"
        y="126"
        textAnchor="middle"
        className="fill-primary font-bold"
        fontSize="12"
      >
        E
      </text>
      <text
        x="80"
        y="126"
        textAnchor="middle"
        className="fill-primary font-bold"
        fontSize="12"
      >
        F
      </text>

      {/* Última gota caindo */}
      <line
        x1="60"
        y1="156"
        x2="60"
        y2="168"
        className="stroke-muted-foreground/50"
        strokeWidth="2"
        strokeDasharray="3 3"
      />
      <path
        d="M60 172 C60 172 53 181 53 185 A7 7 0 0 0 67 185 C67 181 60 172 60 172 Z"
        className="fill-primary"
      />
      <ellipse cx="60" cy="198" rx="36" ry="4" className="fill-muted" />
    </svg>
  );
}

// viewBox bem largo com a estrada no centro: o "slice" corta as laterais no
// celular e só escala um pouco no desktop, sem distorcer a perspectiva.
export function EmptyRoad({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 160"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className={className}
    >
      {/* Morros ao fundo */}
      <path
        d="M0 70 Q150 20 330 56 T660 44 T960 52 T1200 40 V160 H0 Z"
        className="fill-muted/60"
      />
      <path
        d="M0 80 Q200 50 420 72 T800 70 T1200 66 V160 H0 Z"
        className="fill-muted"
      />

      {/* Estrada em perspectiva */}
      <path d="M592 70 H608 L790 160 H410 Z" className="fill-background" />
      <path
        d="M592 70 L410 160 M608 70 L790 160"
        className="fill-none stroke-border"
        strokeWidth="2"
      />
      <path
        d="M600 74 V160"
        className="fill-none stroke-border"
        strokeWidth="3"
        strokeDasharray="6 12"
      />
    </svg>
  );
}
