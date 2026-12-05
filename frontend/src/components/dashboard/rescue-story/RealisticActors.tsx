/**
 * Realistic 2.5D adult human figures (~1:7.5 head-to-body proportions)
 * and a detailed delivery motorcycle for the EcoShare AI rescue story.
 */

interface AdultStaffProps {
  x?: number;
  y?: number;
  scale?: number;
  flip?: boolean;
  variant: "hostel" | "chef" | "household" | "ngo";
  armPose?: "idle" | "ladle" | "carry" | "serve" | "clipboard" | "inspect";
}

export function RealisticStaffFigure({
  x = 0,
  y = 0,
  scale = 1,
  flip = false,
  variant,
  armPose = "idle",
}: AdultStaffProps) {
  const shirtFill =
    variant === "ngo"
      ? "#047857"
      : variant === "household"
        ? "#0f766e"
        : "#f8fafc";
  const apronFill =
    variant === "chef"
      ? "#0f172a"
      : variant === "hostel"
        ? "#059669"
        : variant === "household"
          ? "#10b981"
          : "#ecfdf5";
  const pantsFill = "#1e293b";
  const skinFill =
    variant === "hostel" ? "#d99b72" : variant === "household" ? "#c98b63" : "#c6865c";
  const hairFill = "#1f2937";
  const transform = `translate(${x}, ${y}) scale(${flip ? -scale : scale}, ${scale})`;

  return (
    <g transform={transform}>
      {/* Ground Contact Shadow */}
      <ellipse cx="0" cy="126" rx="16" ry="4" fill="#064e3b" opacity="0.16" />

      {/* Legs & Shoes (natural adult proportions) */}
      <path d="M-8,72 L-10,120 L-3,120 L-1,74 Z" fill={pantsFill} />
      <path d="M2,74 L4,120 L11,120 L9,72 Z" fill="#0f172a" />
      {/* Shoes */}
      <path d="M-11,119 L-1,119 L-1,125 L-13,125 Q-13,121 -11,119 Z" fill="#111827" />
      <path d="M3,119 L14,119 Q16,121 15,125 L3,125 Z" fill="#111827" />

      {/* Back Arm */}
      <path
        d="M-9,33 L-15,54 L-12,67"
        fill="none"
        stroke={shirtFill}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="-12" cy="69" r="3" fill={skinFill} />

      {/* Torso / Coat */}
      <path
        d="M-12,28 Q0,25 12,28 L11,74 L-11,74 Z"
        fill={shirtFill}
        stroke="#cbd5e1"
        strokeWidth="0.8"
      />

      {/* Apron or NGO Vest */}
      {variant === "ngo" ? (
        <path d="M-11,30 L11,30 L10,72 L-10,72 Z" fill="#065f46" opacity="0.92" />
      ) : (
        <path d="M-8,34 L8,34 L10,84 L-10,84 Z" fill={apronFill} />
      )}
      {variant !== "ngo" && (
        <path d="M-5,28 L-5,35 M5,28 L5,35" stroke="#047857" strokeWidth="1.5" />
      )}

      {/* Neck & Realistic Adult Head */}
      <rect x="-3" y="21" width="6" height="7" rx="2" fill={skinFill} />
      <ellipse cx="0" cy="13" rx="7.5" ry="9" fill={skinFill} />
      {/* Hair / Hygienic Cap */}
      {variant === "chef" || variant === "hostel" ? (
        <>
          <path d="M-7.5,11 Q0,3 7.5,11 L7.5,7 Q0,1 -7.5,7 Z" fill={hairFill} />
          <path
            d={
              variant === "chef"
                ? "M-8,8 L-7,-5 Q0,-9 7,-5 L8,8 Z"
                : "M-8,8 Q0,-2 8,8 L8,4 Q0,-4 -8,4 Z"
            }
            fill="#ffffff"
            stroke="#94a3b8"
            strokeWidth="0.7"
          />
        </>
      ) : (
        <path d="M-7.5,12 Q-6,3 1,3 Q8,3 7.5,12 Q3,7 -7.5,12 Z" fill={hairFill} />
      )}

      {/* Front Arm by Pose */}
      {armPose === "ladle" && (
        <g className="story-gentle-action">
          <path
            d="M9,33 L21,47 L31,49"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="49" r="3" fill={skinFill} />
          {/* Stainless Ladle */}
          <path d="M32,49 L44,61" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="46" cy="63" rx="4" ry="2.2" fill="#94a3b8" />
        </g>
      )}
      {armPose === "carry" && (
        <g>
          <path
            d="M9,33 L18,49 L29,48"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="30" cy="48" r="3" fill={skinFill} />
        </g>
      )}
      {armPose === "clipboard" && (
        <g>
          <path
            d="M9,33 L16,50 L24,47"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="47" r="3" fill={skinFill} />
          <rect
            x="21"
            y="38"
            width="9"
            height="13"
            rx="1.5"
            fill="#ffffff"
            stroke="#475569"
            strokeWidth="1"
            transform="rotate(-14 24 44)"
          />
        </g>
      )}
      {armPose === "inspect" && (
        <g className="story-gentle-action">
          <path
            d="M9,33 L17,48 L27,45"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="28" cy="45" r="3" fill={skinFill} />
          <rect
            x="23"
            y="36"
            width="10"
            height="13"
            rx="1.5"
            fill="#ecfdf5"
            stroke="#059669"
            strokeWidth="1"
          />
          <path
            d="M25.5,42.5 L27.5,44.5 L31,40.5"
            fill="none"
            stroke="#059669"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      )}
      {armPose === "serve" && (
        <g className="story-gentle-action">
          <path
            d="M9,33 L20,46 L32,45"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="33" cy="45" r="3" fill={skinFill} />
          {/* Serving Tray / Meal Box */}
          <rect x="27" y="40" width="16" height="6" rx="1.5" fill="#059669" />
          <rect x="29" y="37" width="12" height="3.5" rx="1" fill="#f8fafc" />
        </g>
      )}
      {armPose === "idle" && (
        <g>
          <path
            d="M9,33 L12,53 L10,67"
            fill="none"
            stroke={shirtFill}
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <circle cx="10" cy="69" r="3" fill={skinFill} />
        </g>
      )}
    </g>
  );
}

interface CommunityRecipientProps {
  x?: number;
  y?: number;
  scale?: number;
  shirtColor?: string;
}

export function CommunityRecipientFigure({
  x = 0,
  y = 0,
  scale = 1,
  shirtColor = "#475569",
}: CommunityRecipientProps) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      <ellipse cx="0" cy="126" rx="15" ry="4" fill="#064e3b" opacity="0.14" />
      <path d="M-7,74 L-9,120 L-2,120 L-1,74 Z" fill="#334155" />
      <path d="M2,74 L3,120 L10,120 L8,74 Z" fill="#1e293b" />
      <path d="M-10,119 L-1,119 L-1,125 L-11,125 Z" fill="#0f172a" />
      <path d="M3,119 L12,119 L12,125 L3,125 Z" fill="#0f172a" />
      <path d="M-11,29 Q0,26 11,29 L10,75 L-10,75 Z" fill={shirtColor} />
      <rect x="-3" y="21" width="6" height="7" rx="2" fill="#c6865c" />
      <ellipse cx="0" cy="13" rx="7.2" ry="8.8" fill="#c6865c" />
      <path d="M-7.5,11 Q0,2 7.5,11 Q2,7 -7.5,11 Z" fill="#1f2937" />
      {/* Outstretched Hands Receiving Meal Respectfully */}
      <path
        d="M-8,35 L-19,47 L-28,46"
        fill="none"
        stroke={shirtColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="-29" cy="46" r="3" fill="#c6865c" />
    </g>
  );
}

interface DeliveryMotorcycleProps {
  x?: number;
  y?: number;
  scale?: number;
  moving?: boolean;
  hasCargo?: boolean;
  riderStanding?: boolean;
  showHeadlight?: boolean;
}

export function DeliveryMotorcycle({
  x = 0,
  y = 0,
  scale = 1,
  moving = false,
  hasCargo = true,
  riderStanding = false,
  showHeadlight = true,
}: DeliveryMotorcycleProps) {
  const wheelClass = moving ? "story-wheel-spin" : "";
  const bikeBodyClass = moving ? "story-bike-suspension" : "";

  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* Ground Contact Shadow */}
      <ellipse cx="66" cy="94" rx="64" ry="7" fill="#064e3b" opacity="0.22" />

      <g className={bikeBodyClass}>
        {/* Headlight Beam */}
        {showHeadlight && (
          <polygon
            points="115,38 195,22 195,68 115,47"
            fill="#fef3c7"
            opacity="0.24"
          />
        )}

        {/* Rear Alloy Wheel + Tire + Disc Brake */}
        <g className={wheelClass}>
          <circle cx="24" cy="70" r="21" fill="#1e293b" />
          <circle cx="24" cy="70" r="14" fill="#cbd5e1" />
          <circle cx="24" cy="70" r="11" fill="#334155" />
          <line x1="24" y1="56" x2="24" y2="84" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="10" y1="70" x2="38" y2="70" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="14" y1="60" x2="34" y2="80" stroke="#e2e8f0" strokeWidth="1.4" />
          <line x1="34" y1="60" x2="14" y2="80" stroke="#e2e8f0" strokeWidth="1.4" />
          <circle cx="24" cy="70" r="4" fill="#0f172a" />
        </g>

        {/* Front Alloy Wheel + Tire + Disc Brake */}
        <g className={wheelClass}>
          <circle cx="108" cy="70" r="21" fill="#1e293b" />
          <circle cx="108" cy="70" r="14" fill="#cbd5e1" />
          <circle cx="108" cy="70" r="11" fill="#334155" />
          <line x1="108" y1="56" x2="108" y2="84" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="94" y1="70" x2="122" y2="70" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="98" y1="60" x2="118" y2="80" stroke="#e2e8f0" strokeWidth="1.4" />
          <line x1="118" y1="60" x2="98" y2="80" stroke="#e2e8f0" strokeWidth="1.4" />
          <circle cx="108" cy="70" r="4" fill="#0f172a" />
        </g>

        {/* Swingarm & Exhaust Pipe */}
        <path d="M24,70 L56,64" stroke="#475569" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M20,73 L54,71 L62,67" fill="none" stroke="#64748b" strokeWidth="4" strokeLinecap="round" />
        <rect x="14" y="68" width="22" height="6" rx="2.5" fill="#94a3b8" />

        {/* Engine & Chassis Block */}
        <rect x="48" y="49" width="26" height="20" rx="4" fill="#334155" />
        <rect x="52" y="53" width="16" height="10" rx="2" fill="#475569" />

        {/* Rear Mudguard & Cargo Frame */}
        <path d="M6,53 Q24,41 42,52" fill="none" stroke="#065f46" strokeWidth="4" strokeLinecap="round" />
        <path d="M12,42 L44,42 L48,49" fill="none" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />

        {/* Fuel Tank & Seat */}
        <path d="M40,42 Q56,43 68,38 L66,49 L40,49 Z" fill="#0f172a" />
        <path d="M65,36 Q82,27 94,36 L88,48 L66,48 Z" fill="#059669" />

        {/* Front Telescopic Fork, Mudguard & Headlight */}
        <path d="M90,26 L108,70" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
        <path d="M96,50 Q108,44 120,52" fill="none" stroke="#065f46" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M88,26 L98,23" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="97" y="31" width="14" height="11" rx="3" fill="#1e293b" />
        <ellipse cx="112" cy="36.5" rx="3" ry="4.5" fill="#fef08a" />

        {/* Visible Insulated EcoShare Food Cargo Boxes on Rear Rack */}
        {hasCargo && (
          <g transform="translate(8, 12)">
            {/* Bottom Insulated Box */}
            <rect
              x="0"
              y="14"
              width="34"
              height="16"
              rx="2.5"
              fill="#047857"
              stroke="#a7f3d0"
              strokeWidth="1.2"
            />
            <rect x="4" y="18" width="26" height="4" rx="1" fill="#ecfdf5" opacity="0.9" />
            {/* Top Insulated Box */}
            <rect
              x="2"
              y="0"
              width="30"
              height="13.5"
              rx="2"
              fill="#059669"
              stroke="#d1fae5"
              strokeWidth="1.2"
            />
            <rect x="7" y="4" width="20" height="3.5" rx="1" fill="#ecfdf5" opacity="0.9" />
            {/* Securing Cargo Strap */}
            <line x1="17" y1="-1" x2="17" y2="30" stroke="#0f172a" strokeWidth="1.8" />
          </g>
        )}

        {/* Realistic Adult Volunteer Rider */}
        {!riderStanding && (
          <g>
            {/* Leg on Footpeg */}
            <path
              d="M52,44 L68,53 L64,71"
              fill="none"
              stroke="#1e293b"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M60,70 L71,70 L71,75 L59,75 Z" fill="#0f172a" />

            {/* Riding Jacket Torso */}
            <path
              d="M47,42 L58,18 L73,20 L62,45 Z"
              fill="#065f46"
              stroke="#047857"
              strokeWidth="0.8"
            />
            {/* High-Visibility Safety Stripe */}
            <line x1="53" y1="30" x2="66" y2="32" stroke="#34d399" strokeWidth="2.5" />

            {/* Arm reaching Handlebars */}
            <path
              d="M66,22 L78,30 L92,25"
              fill="none"
              stroke="#047857"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="93" cy="25" r="3" fill="#1e293b" />

            {/* Full-Face Realistic Motorcycle Helmet */}
            <ellipse cx="69" cy="10" rx="9" ry="8.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
            <path d="M71,6 L78,8 L77,13 L70,13 Z" fill="#0f172a" />
            <path d="M61,11 Q69,16 77,14" fill="none" stroke="#059669" strokeWidth="2" />
          </g>
        )}
      </g>
    </g>
  );
}
