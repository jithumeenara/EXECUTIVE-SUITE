import type { ReactNode } from "react";
import type { StateCode } from "@/lib/state-names";

// One small picture for each state and union territory (owner, 25 Dec 2026): a coloured disc with
// one thing people know the state by. Drawn here, no pictures from elsewhere. Kerala keeps its
// Kathakali face and a Parliament day the Parliament building (where-now.tsx). Never alone: the
// name is always said beside it or in the label.

/** Disc colour, then the drawing in white on a 100 × 100 field (inside about 20 to 80). */
const DRAWINGS: Record<Exclude<StateCode, "KL">, [string, ReactNode]> = {
  // Palm on an island.
  AN: ["#0e8fa3", <g key="d"><path d="M22 74q28-14 56 0z" /><path d="M48 68q-2-20 6-34" className="ln" /><path d="M54 34q-14-12-26 0 14-2 26 0zM54 34q12-12 24 2-12-4-24-2zM54 34q-14 2-16 16 8-10 16-16zM54 34q12 4 12 18-6-12-12-18z" /></g>],
  // Chillies.
  AP: ["#b3261e", <g key="d"><path d="M34 34q-10 26 14 44 -4-22 2-42q-8-8-16-2z" /><path d="M56 34q14 18 2 44q24-12 12-42q-6-8-14-2z" /><path d="M42 34q2-10 10-12M63 32q-2-8-10-10" className="ln" /></g>],
  // Sun over the hills.
  AR: ["#c4570c", <g key="d"><path d="M20 74l20-26 12 14 10-12 18 24z" /><path d="M36 44a14 14 0 0128 0z" /><path d="M50 20v6M31 28l4 5M69 28l-4 5" className="ln" /></g>],
  // Two leaves and a bud.
  AS: ["#2c7a3f", <g key="d"><path d="M50 60q-28 0-30-28 26 0 30 28zM50 60q28 0 30-28-26 0-30 28zM50 52q-10-16 0-32 10 16 0 32z" /><path d="M50 58v22" className="ln" /></g>],
  // Bodhi leaf.
  BR: ["#8a6a12", <g key="d"><path d="M50 82q2-12 0-14Q22 62 24 40q12-14 26-4 14-10 26 4 2 22-26 28z" /><path d="M50 36v30" className="cut" /></g>],
  // Open hand.
  CH: ["#3c6e9e", <path key="d" d="M34 78V52l-10-10 6-6 10 8V26h7v18h3V20h7v24h3V26h7v20h3V34h7v26q0 12-10 18z" />],
  // Waterfall.
  CG: ["#1f7a6d", <g key="d"><path d="M20 28h22v44H20zM58 28h22v44H58z" /><path d="M46 30v40M50 28v46M54 30v40M24 80h52" className="ln" /></g>],
  // Fort by the sea.
  DH: ["#7a5a9e", <g key="d"><path d="M24 66V36h8v6h8v-6h8v6h4v-6h8v6h8v-6h8v30z" /><path d="M22 76q7-6 14 0t14 0 14 0 14 0" className="ln" /><path d="M46 66V54h8v12z" className="cutf" /></g>],
  // India Gate.
  DL: ["#a3492a", <g key="d"><path d="M26 28h48v8H26zM30 38h40v40H60V58a10 10 0 00-20 0v20H30zM36 20h28v6H36z" /></g>],
  // Church.
  GA: ["#d07a10", <g key="d"><path d="M50 16v14M44 22h12" className="ln" /><path d="M36 78V44l14-14 14 14v34H54V64h-8v14zM20 78V54h12v24zM68 78V54h12v24z" /></g>],
  // Kite.
  GJ: ["#cf3f6b", <g key="d"><path d="M50 18l24 26-24 26-24-26z" /><path d="M50 18v52M26 44h48" className="cut" /><path d="M50 70q8 6 0 14" className="ln" /></g>],
  // Chariot wheel.
  HR: ["#98631a", <g key="d"><circle cx="50" cy="50" r="27" className="ln" /><path d="M50 23v54M23 50h54M31 31l38 38M69 31L31 69" className="ln" /><circle cx="50" cy="50" r="7" /></g>],
  // Apple.
  HP: ["#b02a3a", <g key="d"><path d="M50 40q-8-8-18-3-12 8-6 26 6 18 18 17 6-3 12 0 12 1 18-17 6-18-6-26-10-5-18 3z" /><path d="M50 38q0-10 6-16" className="ln" /><path d="M58 28q8-10 18-6-6 10-18 6z" /></g>],
  // Shikara boat.
  JK: ["#2b6cb0", <g key="d"><path d="M16 56q34 18 68 0-8 18-34 18T16 56z" /><path d="M34 32h32l6 8H28z" /><path d="M36 40v20M64 40v20" className="ln" /></g>],
  // Trees.
  JH: ["#3f7d20", <g key="d"><path d="M36 22l18 26H44l12 18H16l12-18H18zM68 36l14 20h-6l8 12H56l4-6h-4z" /><path d="M36 66v14M70 68v12" className="ln" /></g>],
  // Palace with domes.
  KA: ["#b8860b", <g key="d"><path d="M36 42a14 14 0 0128 0zM20 54a8 8 0 0116 0zM64 54a8 8 0 0116 0z" /><path d="M20 56h60v22H56V66a6 6 0 00-12 0v12H20z" /><path d="M36 44h28v10H36z" /><path d="M50 18v10" className="ln" /></g>],
  // Snow peaks and flags.
  LA: ["#5b6f9e", <g key="d"><path d="M18 78l24-40 12 18 8-10 20 32z" /><path d="M20 24q30 16 60 0" className="ln" /><path d="M28 28h8v9h-8zM46 32h8v9h-8zM64 28h8v9h-8z" /></g>],
  // Fish.
  LD: ["#0a84a5", <g key="d"><path d="M18 50q20-24 44-4l18-14v36L62 54Q38 74 18 50z" /><circle cx="33" cy="47" r="4" className="cutf" /></g>],
  // Tiger's paw.
  MP: ["#c96a0a", <g key="d"><path d="M50 48q18 4 18 20 0 12-18 8-18 4-18-8 0-16 18-20z" /><ellipse cx="27" cy="46" rx="7" ry="10" /><ellipse cx="42" cy="32" rx="7" ry="10" /><ellipse cx="59" cy="32" rx="7" ry="10" /><ellipse cx="74" cy="46" rx="7" ry="10" /></g>],
  // Gateway of India.
  MH: ["#8f4a1c", <g key="d"><path d="M22 36h56v42H62V60a12 12 0 00-24 0v18H22zM26 22h8v12h-8zM66 22h8v12h-8zM42 34a8 8 0 0116 0z" /></g>],
  // Lotus.
  MN: ["#b0467f", <g key="d"><path d="M50 26q14 18 0 40-14-22 0-40zM30 36q18 8 18 30-20-6-18-30zM70 36q-18 8-18 30 20-6 18-30zM16 52q18-2 30 16-22 6-30-16zM84 52q-18-2-30 16 22 6 30-16z" /></g>],
  // Rain cloud.
  ML: ["#4a6a8a", <g key="d"><path d="M30 56a13 13 0 010-26 18 18 0 0134-4 15 15 0 016 30z" /><path d="M34 64l-4 14M50 64l-4 14M66 64l-4 14" className="ln" /></g>],
  // Bamboo.
  MZ: ["#4d7c2a", <g key="d"><path d="M36 20h9v18h-9zM36 41h9v18h-9zM36 62h9v18h-9zM58 26h9v18h-9zM58 47h9v18h-9z" /><path d="M47 36q10-10 20-12M47 58q-1-8 9-14M34 44q-10-2-14-10" className="ln" /></g>],
  // Hornbill feather.
  NL: ["#3a3a46", <g key="d"><path d="M70 18q-36 8-42 46 34-2 42-46z" /><path d="M26 82q8-26 38-56" className="cut" /><path d="M28 66l-6 16" className="ln" /></g>],
  // Sun temple wheel.
  OD: ["#a8461f", <g key="d"><circle cx="50" cy="50" r="28" className="ln" /><circle cx="50" cy="50" r="17" className="ln" /><circle cx="50" cy="50" r="7" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <circle key={a} cx="50" cy="27.5" r="4" transform={`rotate(${a} 50 50)`} />)}</g>],
  // Lighthouse.
  PY: ["#2a7ab0", <g key="d"><path d="M42 36h16l6 42H36zM40 26h20v8H40zM44 18h12l4 6H40z" /><path d="M64 30l14-6M64 32l14 4M36 30l-14-6M36 32l-14 4" className="ln" /></g>],
  // Drum.
  PB: ["#d1720f", <g key="d"><path d="M28 34q22-10 44 0l4 32q-26 12-52 0z" /><path d="M28 38l12 34M52 32l-12 40M52 32l10 40M72 38L62 72" className="cut" /><path d="M20 22l14 10M80 22L66 32" className="ln" /></g>],
  // Camel.
  RJ: ["#bd7a1e", <path key="d" d="M18 34q0-8 9-8 6 0 6 8l2 16q6-2 8-12 6-10 12 0 4 10 12 10 13 1 13 14l2 18h-6l-4-16-8 1 1 15h-6l-3-15H46l-2 15h-6V64q-10-2-11-14l-1-10-8-2z" />],
  // The high peak.
  SK: ["#4c5fa8", <g key="d"><path d="M14 78l36-56 36 56z" /><path d="M36 46l7 8 7-7 7 7 7-8" className="cut" /></g>],
  // Temple tower.
  TN: ["#a33a2c", <g key="d"><path d="M42 24h16l3 10H39zM37 36h26l3 12H34zM32 50h36l4 12H28zM24 64h52v14H57V68H43v10H24z" /><path d="M44 22v-5M50 22v-6M56 22v-5" className="ln" /></g>],
  // Charminar.
  TG: ["#7b5ea7", <g key="d"><path d="M24 28h9v50h-9zM67 28h9v50h-9zM35 40h30v38H60V62a10 10 0 00-20 0v16h-5z" /><path d="M23 26a5.5 7 0 0111 0zM66 26a5.5 7 0 0111 0z" /></g>],
  // Pineapple.
  TR: ["#b58a10", <g key="d"><path d="M50 40q17 2 17 21t-17 19q-17 0-17-19t17-21z" /><path d="M50 40q-4-12-18-14 6-6 14-1 0-6 4-9 4 3 4 9 8-5 14 1-14 2-18 14z" /><path d="M38 50l22 24M62 50L40 74" className="cut" /></g>],
  // Taj Mahal.
  UP: ["#3d7f8c", <g key="d"><path d="M50 20q22 16 14 28H36q-8-12 14-28z" /><path d="M32 50h36v28H57V66a7 7 0 00-14 0v12H32zM18 36h6v42h-6zM76 36h6v42h-6z" /><path d="M17 34l4-6 4 6zM75 34l4-6 4 6z" /></g>],
  // Mountain and river.
  UK: ["#2f6f5e", <g key="d"><path d="M16 58l22-34 12 18 8-10 26 26z" /><path d="M50 60q-16 8 0 12t0 12" className="ln" /></g>],
  // Howrah Bridge.
  WB: ["#5a5f73", <g key="d"><path d="M14 64h72v7H14z" /><path d="M30 26v50M70 26v50M14 60q14-6 16-32 20 26 40 0 2 26 16 32M42 40v24M50 43v21M58 40v24" className="ln" /></g>],
};

export function StateIcon({ code, className }: { code: StateCode; className?: string }) {
  if (code === "KL") return null;
  const [colour, drawing] = DRAWINGS[code];
  return (
    <svg className={`pic state-pic ${className ?? ""}`} viewBox="0 0 100 100" aria-hidden="true" data-state={code} style={{ color: colour }}>
      <circle cx="50" cy="50" r="49" fill="currentColor" />
      <g>{drawing}</g>
    </svg>
  );
}
