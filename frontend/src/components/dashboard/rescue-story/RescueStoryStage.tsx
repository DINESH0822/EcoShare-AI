import { useEffect, useState } from "react";
import { Leaf, MapPin } from "lucide-react";

import {
  CommunityRecipientFigure,
  DeliveryMotorcycle,
  RealisticStaffFigure,
} from "./RealisticActors";
import { STORY_SCENES, TOTAL_STORY_DURATION_MS } from "./storyTypes";

export function RescueStoryStage() {
  const [activeScene, setActiveScene] = useState(0);
  const [showClosingMessage, setShowClosingMessage] = useState(false);

  // Continuous automatic loop across all 6 scenes (never stops, no manual controls)
  useEffect(() => {
    const currentSpec = STORY_SCENES[activeScene];
    const timer = window.setTimeout(() => {
      setShowClosingMessage(false);
      setActiveScene((prev) => (prev + 1) % STORY_SCENES.length);
    }, currentSpec.durationMs);

    return () => window.clearTimeout(timer);
  }, [activeScene]);

  // Display closing message during the final ~2.8s of Scene 6 before looping back to Scene 1
  useEffect(() => {
    if (activeScene !== 5) return;
    const timer = window.setTimeout(() => {
      setShowClosingMessage(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeScene]);

  const currentScene = STORY_SCENES[activeScene];
  const isClosingOverlayVisible = activeScene === 5 && showClosingMessage;

  return (
    <div className="space-y-3">
      {/* Main 2.5D Wide Cinematic Viewport */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-900/15 bg-[#e9f5ee] shadow-sm">
        {/* Top Overlay: Scene Location & Platform Technology Watermark */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 p-3 sm:px-4 sm:py-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#112a1f] shadow-2xs backdrop-blur-xs">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              {activeScene + 1}/6 · {currentScene.locationTag}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white/90 px-3 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs backdrop-blur-xs">
            <Leaf className="h-3.5 w-3.5 text-emerald-600" />
            <span>EcoShare AI Platform</span>
          </div>
        </div>

        {/* 2.5D SVG Stage */}
        <div className="relative aspect-[16/8.2] min-h-[220px] w-full sm:aspect-[21/8.4]">
          <svg
            viewBox="0 0 960 360"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full select-none"
            role="img"
            aria-label={`EcoShare AI Food Rescue Story: ${currentScene.title}. ${currentScene.caption}`}
          >
            <defs>
              <linearGradient id="kitchenWall" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f1f5f9" />
                <stop offset="100%" stopColor="#e2e8f0" />
              </linearGradient>
              <linearGradient id="steelSurface" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#cbd5e1" />
                <stop offset="50%" stopColor="#f8fafc" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>
              <linearGradient id="warmLightCone" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#fef3c7" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="citySky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dff3e8" />
                <stop offset="100%" stopColor="#f4fbf7" />
              </linearGradient>
              <linearGradient id="asphaltRoad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>
            </defs>

            {/* ============================================================
                SCENE 1: DIFFERENT FOOD DONOR SOURCES MONTAGE
                (Hotels & Restaurants | Events, Catering & Hostels | Homes)
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 0 ? 1 : 0 }}
            >
              {/* Panel 1 Background: Hotel & Restaurant Kitchen */}
              <rect x="0" y="0" width="318" height="255" fill="url(#kitchenWall)" />
              <rect x="0" y="255" width="318" height="105" fill="#d4e5dc" />
              <polygon points="35,40 285,40 305,255 15,255" fill="url(#warmLightCone)" />
              <rect x="34" y="58" width="250" height="28" rx="5" fill="#0f172a" />
              <text
                x="159"
                y="76"
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                HOTELS &amp; RESTAURANTS
              </text>
              <RealisticStaffFigure x={125} y={142} scale={1.12} variant="chef" armPose="ladle" />
              <polygon points="48,208 278,208 290,222 36,222" fill="url(#steelSurface)" />
              <rect x="44" y="222" width="238" height="65" rx="3" fill="#94a3b8" />
              <g transform="translate(170, 190)">
                <rect x="0" y="6" width="84" height="14" rx="2" fill="#475569" />
                <rect x="6" y="2" width="72" height="7" rx="1.5" fill="#f59e0b" opacity="0.88" />
                <path
                  d="M28,-3 Q32,-12 27,-19 M52,-3 Q56,-12 51,-19"
                  stroke="#ffffff"
                  strokeWidth="2"
                  fill="none"
                  strokeLinecap="round"
                  className="story-steam-1"
                />
              </g>

              {/* Architectural Divider 1 */}
              <rect x="318" y="0" width="5" height="360" fill="#065f46" opacity="0.22" />

              {/* Panel 2 Background: Marriage Halls, Catering & Hostels */}
              <rect x="323" y="0" width="314" height="255" fill="#f4f8f6" />
              <rect x="323" y="255" width="314" height="105" fill="#d9eae1" />
              <polygon points="355,40 605,40 625,255 335,255" fill="url(#warmLightCone)" />
              <rect x="348" y="58" width="264" height="28" rx="5" fill="#065f46" />
              <text
                x="480"
                y="76"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="10"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                EVENTS • CATERING • HOSTELS
              </text>
              <RealisticStaffFigure
                x={435}
                y={142}
                scale={1.12}
                variant="hostel"
                armPose="inspect"
              />
              <polygon points="365,208 600,208 612,222 353,222" fill="url(#steelSurface)" />
              <rect x="360" y="222" width="244" height="65" rx="3" fill="#94a3b8" />
              <g transform="translate(485, 186)">
                <rect x="0" y="8" width="88" height="16" rx="2.5" fill="#334155" />
                <rect x="8" y="3" width="72" height="8" rx="1.5" fill="#10b981" opacity="0.82" />
                <path
                  d="M30,-2 Q34,-11 29,-18 M56,-2 Q60,-11 55,-18"
                  stroke="#ffffff"
                  strokeWidth="2"
                  fill="none"
                  strokeLinecap="round"
                  className="story-steam-2"
                />
              </g>

              {/* Architectural Divider 2 */}
              <rect x="637" y="0" width="5" height="360" fill="#065f46" opacity="0.22" />

              {/* Panel 3 Background: Individual Homes & Institutions */}
              <rect x="642" y="0" width="318" height="255" fill="#f8fafc" />
              <rect x="642" y="255" width="318" height="105" fill="#d4e5dc" />
              <rect x="674" y="58" width="254" height="28" rx="5" fill="#047857" />
              <text
                x="801"
                y="76"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="10"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                HOMES &amp; FOOD INSTITUTIONS
              </text>
              {/* Home Kitchen Window */}
              <rect x="780" y="102" width="120" height="66" rx="4" fill="#d1fae5" stroke="#94a3b8" />
              <line x1="840" y1="102" x2="840" y2="168" stroke="#94a3b8" strokeWidth="1.5" />
              <RealisticStaffFigure
                x={745}
                y={142}
                scale={1.12}
                variant="household"
                armPose="carry"
              />
              {/* Clean Home Countertop with Sealed Food Containers */}
              <polygon points="695,208 920,208 932,222 683,222" fill="#e2e8f0" />
              <rect x="692" y="222" width="232" height="65" rx="3" fill="#cbd5e1" />
              <g transform="translate(805, 190)">
                <rect x="0" y="6" width="46" height="12" rx="2" fill="#ffffff" stroke="#64748b" />
                <rect x="0" y="2" width="46" height="4.5" rx="1.5" fill="#059669" />
                <rect x="54" y="6" width="46" height="12" rx="2" fill="#ffffff" stroke="#64748b" />
                <rect x="54" y="2" width="46" height="4.5" rx="1.5" fill="#10b981" />
              </g>
            </g>

            {/* ============================================================
                SCENE 2: SAFE FOOD COLLECTION & PACKAGING
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 1 ? 1 : 0 }}
            >
              <rect x="0" y="0" width="960" height="255" fill="url(#kitchenWall)" />
              <rect x="0" y="255" width="960" height="105" fill="#d3e6dc" />
              <polygon points="200,0 760,0 820,255 140,255" fill="url(#warmLightCone)" />

              <rect x="60" y="60" width="250" height="32" rx="6" fill="#047857" />
              <text
                x="185"
                y="80"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                INSPECTION &amp; FOOD-GRADE SEALING
              </text>

              {/* Staff 1 Inspecting & Portioning, Staff 2 Sealing & Boxing */}
              <RealisticStaffFigure x={315} y={136} scale={1.2} variant="chef" armPose="inspect" />
              <RealisticStaffFigure
                x={625}
                y={138}
                scale={1.18}
                flip
                variant="hostel"
                armPose="carry"
              />

              {/* Stainless Packaging Table */}
              <polygon points="165,204 795,204 818,222 142,222" fill="url(#steelSurface)" />
              <rect x="158" y="222" width="14" height="74" fill="#64748b" />
              <rect x="788" y="222" width="14" height="74" fill="#64748b" />

              {/* Food-Grade Containers Being Portioned & Sealed */}
              <g transform="translate(225, 182)">
                <rect x="0" y="8" width="54" height="14" rx="2.5" fill="#ffffff" stroke="#94a3b8" />
                <rect x="0" y="4" width="54" height="5" rx="1.5" fill="#10b981" />
                <rect x="68" y="8" width="54" height="14" rx="2.5" fill="#ffffff" stroke="#94a3b8" />
                <rect x="68" y="4" width="54" height="5" rx="1.5" fill="#10b981" />
                <rect x="136" y="8" width="54" height="14" rx="2.5" fill="#ffffff" stroke="#94a3b8" />
                <rect x="136" y="4" width="54" height="5" rx="1.5" fill="#059669" />
              </g>

              {/* Insulated Delivery Boxes Arranged for Pickup */}
              <g transform="translate(475, 166)">
                <rect
                  x="0"
                  y="14"
                  width="76"
                  height="26"
                  rx="4"
                  fill="#047857"
                  stroke="#a7f3d0"
                  strokeWidth="1.5"
                />
                <rect x="10" y="22" width="56" height="8" rx="2" fill="#ecfdf5" />
                <rect
                  x="88"
                  y="14"
                  width="76"
                  height="26"
                  rx="4"
                  fill="#059669"
                  stroke="#a7f3d0"
                  strokeWidth="1.5"
                />
                <rect x="98" y="22" width="56" height="8" rx="2" fill="#ecfdf5" />
                <rect
                  x="44"
                  y="-14"
                  width="76"
                  height="26"
                  rx="4"
                  fill="#065f46"
                  stroke="#a7f3d0"
                  strokeWidth="1.5"
                />
                <rect x="54" y="-6" width="56" height="8" rx="2" fill="#ecfdf5" />
              </g>
            </g>

            {/* ============================================================
                SCENE 3: VOLUNTEER PICKUP AT DONOR LOCATION
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 2 ? 1 : 0 }}
            >
              <rect x="0" y="0" width="960" height="255" fill="url(#citySky)" />
              {/* Generic Donor Facility Facade */}
              <rect x="60" y="45" width="330" height="215" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="60" y="45" width="330" height="28" fill="#065f46" />
              <text
                x="225"
                y="63"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                DONOR LOCATION · PICKUP BAY
              </text>
              <rect x="105" y="108" width="110" height="152" fill="#d1fae5" stroke="#64748b" />
              <rect x="245" y="108" width="110" height="85" fill="#e2e8f0" stroke="#94a3b8" />

              <rect x="0" y="255" width="960" height="25" fill="#cbd5e1" />
              <rect x="0" y="280" width="960" height="80" fill="url(#asphaltRoad)" />

              {/* Donor Staff Handing Over Sealed Food Boxes */}
              <RealisticStaffFigure x={355} y={145} scale={1.15} variant="chef" armPose="carry" />

              {/* Animated Box Loading Onto Motorcycle Rear Carrier */}
              <g className="story-box-transfer" transform="translate(382, 188)">
                <rect
                  x="0"
                  y="0"
                  width="36"
                  height="18"
                  rx="3"
                  fill="#059669"
                  stroke="#d1fae5"
                  strokeWidth="1.5"
                />
                <rect x="6" y="6" width="24" height="5" rx="1" fill="#ecfdf5" />
              </g>

              {/* Volunteer Arriving on Motorcycle */}
              <g className={activeScene === 2 ? "story-moto-arrive" : ""}>
                <DeliveryMotorcycle
                  x={485}
                  y={175}
                  scale={1.32}
                  moving={false}
                  hasCargo={true}
                />
              </g>
            </g>

            {/* ============================================================
                SCENE 4: CITY DELIVERY JOURNEY (2.5D PARALLAX SIDE-FOLLOW)
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 3 ? 1 : 0 }}
            >
              <rect x="0" y="0" width="960" height="275" fill="url(#citySky)" />

              {/* Far City Skyline Layer */}
              <g className="story-parallax-slow" fill="#b7d7c7">
                <rect x="40" y="70" width="70" height="190" rx="2" />
                <rect x="130" y="45" width="85" height="215" rx="2" />
                <rect x="240" y="90" width="65" height="170" rx="2" />
                <rect x="330" y="55" width="95" height="205" rx="2" />
                <rect x="455" y="80" width="75" height="180" rx="2" />
                <rect x="560" y="40" width="90" height="220" rx="2" />
                <rect x="680" y="75" width="70" height="185" rx="2" />
                <rect x="780" y="50" width="95" height="210" rx="2" />
                <rect x="900" y="85" width="80" height="175" rx="2" />
                <rect x="1005" y="55" width="90" height="205" rx="2" />
                <rect x="1120" y="70" width="75" height="190" rx="2" />
              </g>

              {/* Mid City Buildings & Streetlamps */}
              <g className="story-parallax-mid">
                <g fill="#95c5ae">
                  <rect x="60" y="130" width="95" height="130" rx="3" />
                  <rect x="220" y="110" width="110" height="150" rx="3" />
                  <rect x="410" y="138" width="90" height="122" rx="3" />
                  <rect x="580" y="115" width="115" height="145" rx="3" />
                  <rect x="780" y="130" width="100" height="130" rx="3" />
                  <rect x="960" y="112" width="110" height="148" rx="3" />
                  <rect x="1150" y="132" width="95" height="128" rx="3" />
                </g>
                {[180, 370, 540, 740, 920, 1110, 1300].map((lx) => (
                  <g key={lx} transform={`translate(${lx}, 168)`}>
                    <rect x="0" y="0" width="4" height="92" fill="#475569" />
                    <path d="M0,0 L16,0 L14,5 L0,5 Z" fill="#334155" />
                    <ellipse cx="12" cy="6" rx="5" ry="2.5" fill="#fef08a" />
                  </g>
                ))}
              </g>

              {/* Elevated Curb & Multi-Lane City Road */}
              <rect x="0" y="256" width="960" height="18" fill="#cbd5e1" />
              <rect x="0" y="274" width="960" height="86" fill="url(#asphaltRoad)" />
              <line
                x1="0"
                y1="316"
                x2="960"
                y2="316"
                stroke="#f8fafc"
                strokeWidth="4"
                strokeDasharray="36 24"
                opacity="0.7"
                className="story-road-dash"
              />

              {/* Side-Follow Motorcycle With Visible Food Packages */}
              <DeliveryMotorcycle
                x={365}
                y={184}
                scale={1.42}
                moving={true}
                hasCargo={true}
                showHeadlight={true}
              />
            </g>

            {/* ============================================================
                SCENE 5: INDEPENDENT NGO RECEIPT & VERIFICATION
                (Generic Charitable Trusts, Shelters, Orphanages, Old-Age Homes)
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 4 ? 1 : 0 }}
            >
              <rect x="0" y="0" width="960" height="255" fill="url(#citySky)" />

              {/* Secondary Community Facility Wing */}
              <rect
                x="690"
                y="88"
                width="245"
                height="172"
                rx="3"
                fill="#f1f5f9"
                stroke="#cbd5e1"
              />
              <rect x="690" y="88" width="245" height="24" fill="#334155" />
              <text
                x="812.5"
                y="104"
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                SHELTER • ORPHANAGE • OLD-AGE HOME
              </text>
              <rect x="735" y="132" width="62" height="52" fill="#d1fae5" stroke="#94a3b8" />
              <rect x="825" y="132" width="62" height="52" fill="#d1fae5" stroke="#94a3b8" />

              {/* Primary Independent Charitable Trust / Food-Relief NGO Building */}
              <rect
                x="455"
                y="42"
                width="310"
                height="218"
                rx="4"
                fill="#ffffff"
                stroke="#cbd5e1"
              />
              <rect x="455" y="42" width="310" height="32" fill="#047857" />
              <text
                x="610"
                y="62"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="11"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                CHARITABLE TRUST &amp; FOOD-RELIEF NGO
              </text>
              <rect x="495" y="106" width="110" height="154" fill="#d1fae5" stroke="#64748b" />
              <rect x="630" y="106" width="110" height="92" fill="#ecfdf5" stroke="#94a3b8" />

              <rect x="0" y="255" width="960" height="25" fill="#cbd5e1" />
              <rect x="0" y="280" width="960" height="80" fill="url(#asphaltRoad)" />

              {/* Arrived Delivery Motorcycle */}
              <DeliveryMotorcycle
                x={175}
                y={175}
                scale={1.32}
                moving={false}
                hasCargo={true}
              />

              {/* Independent NGO Staff Receiving & Inspecting Packages */}
              <RealisticStaffFigure
                x={415}
                y={145}
                scale={1.15}
                flip
                variant="ngo"
                armPose="carry"
              />
              <RealisticStaffFigure
                x={505}
                y={145}
                scale={1.16}
                flip
                variant="ngo"
                armPose="clipboard"
              />

              {/* Unloaded Food Packages Being Verified */}
              <g transform="translate(345, 212)">
                <rect
                  x="0"
                  y="0"
                  width="50"
                  height="22"
                  rx="3"
                  fill="#047857"
                  stroke="#a7f3d0"
                  strokeWidth="1.2"
                />
                <rect x="7" y="7" width="36" height="6" rx="1" fill="#ecfdf5" />
                <rect
                  x="4"
                  y="-22"
                  width="42"
                  height="20"
                  rx="3"
                  fill="#059669"
                  stroke="#a7f3d0"
                  strokeWidth="1.2"
                />
              </g>
            </g>

            {/* ============================================================
                SCENE 6: RESPECTFUL COMMUNITY FOOD DISTRIBUTION
            ============================================================ */}
            <g
              className="transition-opacity duration-700"
              style={{ opacity: activeScene === 5 ? 1 : 0 }}
            >
              <rect x="0" y="0" width="960" height="255" fill="#f2f9f5" />
              <rect x="0" y="255" width="960" height="105" fill="#dcece3" />
              <polygon points="180,0 780,0 860,255 100,255" fill="url(#warmLightCone)" />

              <rect x="60" y="60" width="260" height="32" rx="6" fill="#065f46" />
              <text
                x="190"
                y="80"
                textAnchor="middle"
                fill="#ecfdf5"
                fontSize="11"
                fontWeight="700"
                fontFamily="Inter, sans-serif"
              >
                COMMUNITY KITCHEN &amp; MEAL SERVICE
              </text>

              {/* NGO Staff Serving Prepared Meals Respectfully */}
              <RealisticStaffFigure x={295} y={138} scale={1.18} variant="ngo" armPose="serve" />

              {/* Serving Counter */}
              <polygon points="160,206 430,206 450,222 140,222" fill="url(#steelSurface)" />
              <rect x="145" y="222" width="300" height="72" rx="4" fill="#065f46" />
              <rect x="200" y="186" width="84" height="20" rx="3" fill="#e2e8f0" stroke="#64748b" />

              {/* Community Recipients Receiving Meals Respectfully */}
              <CommunityRecipientFigure x={495} y={142} scale={1.16} shirtColor="#334155" />
              <CommunityRecipientFigure x={585} y={144} scale={1.14} shirtColor="#0f766e" />
              <CommunityRecipientFigure x={675} y={142} scale={1.16} shirtColor="#475569" />
            </g>
          </svg>

          {/* Scene 6 Closing Message Overlay (EcoShare AI shown as tech platform only) */}
          {isClosingOverlayVisible && (
            <div className="story-fade-up absolute inset-0 z-10 flex items-center justify-center bg-[#0b2519]/70 px-6 text-center backdrop-blur-[2px]">
              <div className="max-w-2xl space-y-2 rounded-2xl border border-emerald-400/25 bg-[#0f3323]/92 px-6 py-5 shadow-xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                  <Leaf className="h-3.5 w-3.5" />
                  <span>EcoShare AI Technology Platform</span>
                </div>
                <p className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  &ldquo;Together, We Rescue Food and Reduce Hunger.&rdquo;
                </p>
              </div>
            </div>
          )}

          {/* Bottom Caption Bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#0d241a]/88 via-[#0d241a]/48 to-transparent px-4 pt-8 pb-3 text-white">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-display text-sm font-bold sm:text-base">
                  {currentScene.title}
                </p>
                <p className="text-xs text-emerald-50/95">{currentScene.caption}</p>
              </div>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-100 backdrop-blur-xs">
                {Math.round(TOTAL_STORY_DURATION_MS / 1000)}s Continuous Journey
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Passive 6-Stage Progress Indicator Strip (Non-Interactive) */}
      <div
        aria-label="Food rescue story progress"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
      >
        {STORY_SCENES.map((scene, index) => {
          const isCurrent = index === activeScene;
          const isCompleted = index < activeScene;
          return (
            <div
              key={scene.id}
              className={`rounded-xl border px-3 py-2 transition ${
                isCurrent
                  ? "border-emerald-700/40 bg-emerald-700 text-white shadow-xs"
                  : isCompleted
                    ? "border-emerald-700/20 bg-emerald-50/70 text-emerald-900"
                    : "border-emerald-900/10 bg-white text-slate-500"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                <span className={isCurrent ? "text-emerald-200" : "text-emerald-700"}>
                  0{index + 1}
                </span>
                {isCurrent && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
                )}
              </div>
              <p className="mt-0.5 truncate text-xs font-semibold">{scene.shortLabel}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
