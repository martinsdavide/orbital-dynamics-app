import React, { useState } from 'react';
import type { ReferenceFrame, ScaleMode, EphemerisState, PlanetKey } from '../../types/celestial';
import { Layers, Globe2, Compass, Sun, ShieldAlert, Disc, Eye, ChevronDown, ChevronUp } from 'lucide-react';

interface SystemViewControlsProps {
  referenceFrame: ReferenceFrame;
  onChangeFrame: (frame: ReferenceFrame) => void;
  scaleMode: ScaleMode;
  onChangeScale: (scale: ScaleMode) => void;
  showEarthMoonLagrange: boolean;
  showSunEarthLagrange: boolean;
  onToggleSunEarthLagrange: () => void;
  onToggleEarthMoonLagrange: () => void;
  showEarthOrbit: boolean;
  onToggleEarthOrbit: () => void;
  showMoonOrbit: boolean;
  onToggleMoonOrbit: () => void;
  showComposedMoonSunOrbit: boolean;
  onToggleComposedMoonSunOrbit: () => void;
  showLunarSOI: boolean;
  onToggleLunarSOI: () => void;
  showAtmosphereGlow: boolean;
  onToggleAtmosphere: () => void;
  showGeocentricSolarOrbit: boolean;
  onToggleGeocentricSolarOrbit: () => void;
  showEarthUmbraShadow: boolean;
  onToggleEarthUmbraShadow: () => void;
  showGeoLeoBelts: boolean;
  onToggleGeoLeoBelts: () => void;
  showLineOfNodes: boolean;
  onToggleLineOfNodes: () => void;
  showKuiperBelt: boolean;
  onToggleKuiperBelt: () => void;
  showAsteroidBelt: boolean;
  onToggleAsteroidBelt: () => void;
  showPlanetaryOrbits?: boolean;
  onTogglePlanetaryOrbits?: () => void;
  showPlanetLabels?: boolean;
  onTogglePlanetLabels?: () => void;
  onViewHalley: () => void;
  onOpenHalleyLab: () => void;
  ephemeris: EphemerisState;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const SystemViewControls: React.FC<SystemViewControlsProps> = ({
  referenceFrame,
  onChangeFrame,
  scaleMode,
  onChangeScale,
  showEarthMoonLagrange,
  showSunEarthLagrange,
  onToggleSunEarthLagrange,
  onToggleEarthMoonLagrange,
  showEarthOrbit,
  onToggleEarthOrbit,
  showMoonOrbit,
  onToggleMoonOrbit,
  showComposedMoonSunOrbit,
  onToggleComposedMoonSunOrbit,
  showLunarSOI,
  onToggleLunarSOI,
  showAtmosphereGlow,
  onToggleAtmosphere,
  showGeocentricSolarOrbit,
  onToggleGeocentricSolarOrbit,
  showEarthUmbraShadow,
  onToggleEarthUmbraShadow,
  showGeoLeoBelts,
  onToggleGeoLeoBelts,
  showLineOfNodes,
  onToggleLineOfNodes,
  showKuiperBelt,
  onToggleKuiperBelt,
  showAsteroidBelt,
  onToggleAsteroidBelt,
  showPlanetaryOrbits = true,
  onTogglePlanetaryOrbits,
  showPlanetLabels = true,
  onTogglePlanetLabels,
  onViewHalley,
  onOpenHalleyLab,
  ephemeris,
  isCollapsed,
  onToggleCollapse,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed = isCollapsed !== undefined ? isCollapsed : internalCollapsed;
  const toggleCollapse = onToggleCollapse || (() => setInternalCollapsed(!internalCollapsed));

  const [selectedPlanetKey, setSelectedPlanetKey] = useState<PlanetKey>('mars');
  const selectedPlanet =
    [...ephemeris.planets, ...ephemeris.dwarfPlanets].find(p => p.key === selectedPlanetKey) ?? ephemeris.planets[0];

  if (collapsed) {
    return (
      <div className="absolute top-16 left-4 z-20">
        <button
          onClick={toggleCollapse}
          className="flex items-center space-x-2 px-3.5 py-2.5 bg-gray-950/90 backdrop-blur-md border border-gray-800/80 rounded-2xl text-gray-200 shadow-2xl hover:border-blue-500/50 hover:bg-gray-900/90 transition-all group"
          title="Expand Orbital System Settings"
        >
          <Layers className="w-4 h-4 text-blue-400 group-hover:rotate-12 transition-transform" />
          <span className="font-semibold text-xs uppercase tracking-wider text-gray-300">
            Orbital System
          </span>
          <ChevronDown className="w-4 h-4 text-gray-400 group-hover:text-blue-400 transition-colors ml-1" />
        </button>
      </div>
    );
  }

  return (
    <div className="absolute top-16 left-4 z-20 w-84 bg-gray-950/85 backdrop-blur-md border border-gray-800/80 rounded-2xl p-4 text-gray-200 shadow-2xl space-y-4 max-h-[calc(100vh-130px)] overflow-y-auto font-sans">
      <div className="flex items-center justify-between pb-2 border-b border-gray-800">
        <div className="flex items-center space-x-2">
          <Layers className="w-4 h-4 text-blue-400" />
          <span className="font-semibold text-xs uppercase tracking-wider text-gray-300">
            Orbital System Settings
          </span>
        </div>
        <button
          onClick={toggleCollapse}
          className="p-1 text-gray-400 hover:text-gray-200 hover:bg-gray-800/80 rounded-lg transition-colors"
          title="Collapse panel"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-1.5">
        <label className="text-[11px] font-mono uppercase text-gray-400 flex items-center space-x-1.5">
          <Compass className="w-3.5 h-3.5 text-cyan-400" />
          <span>Coordinate Reference Frame</span>
        </label>
        <div className="grid grid-cols-2 gap-1 bg-gray-900/90 p-1 rounded-xl border border-gray-800 text-xs">
          <button
            onClick={() => onChangeFrame('heliocentric')}
            className={`py-1.5 rounded-lg text-center font-medium transition-all ${
              referenceFrame === 'heliocentric'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Heliocentric
          </button>
          <button
            onClick={() => onChangeFrame('geocentric')}
            className={`py-1.5 rounded-lg text-center font-medium transition-all ${
              referenceFrame === 'geocentric'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Geocentric
          </button>
          <button
            onClick={() => onChangeFrame('barycentric')}
            className={`col-span-2 py-1.5 rounded-lg text-center font-medium transition-all ${
              referenceFrame === 'barycentric'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Earth–Moon Barycentric
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-[11px] font-mono uppercase text-gray-400 flex items-center space-x-1.5">
          <Globe2 className="w-3.5 h-3.5 text-blue-400" />
          <span>Scale Proportions</span>
        </label>
        <div className="grid grid-cols-2 gap-1 bg-gray-900/90 p-1 rounded-xl border border-gray-800 text-xs">
          <button
            onClick={() => onChangeScale('visual')}
            className={`py-1.5 rounded-lg text-center font-medium transition-all ${
              scaleMode === 'visual'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Enhanced Visual
          </button>
          <button
            onClick={() => onChangeScale('true')}
            className={`py-1.5 rounded-lg text-center font-medium transition-all ${
              scaleMode === 'true'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            True 1:1 Scale
          </button>
        </div>
        <div className="p-2 rounded-xl bg-gray-900/60 border border-gray-800 text-[10px] font-mono text-gray-400">
          {scaleMode === 'true' ? (
            <span className="text-emerald-300">
              📏 <strong>True 1:1 Scale:</strong> Distance is 60.33 Earth radii (384,400 km). Moon diameter is 27.3% of Earth.
            </span>
          ) : (
            <span className="text-blue-300">
              👁️ <strong>Enhanced Visual:</strong> Body sizes and cislunar distances scaled for simultaneous multi-body viewing.
            </span>
          )}
        </div>
      </div>

      {/* Geocentric Specific Features */}
      {referenceFrame !== 'heliocentric' && (
        <div className="space-y-2 pt-2 border-t border-gray-800/80 text-xs">
          <label className="text-[11px] font-mono uppercase text-amber-400 flex items-center space-x-1.5 font-bold">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span>Geocentric Celestial Features</span>
          </label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-amber-300">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block shadow-sm shadow-amber-400/50" />
              <span>Apparent Ecliptic Solar Orbit (Sun vs Earth)</span>
            </span>
            <input
              type="checkbox"
              checked={showGeocentricSolarOrbit}
              onChange={onToggleGeocentricSolarOrbit}
              className="w-4 h-4 rounded text-amber-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-indigo-300">
              <ShieldAlert className="w-3.5 h-3.5 text-indigo-400" />
              <span>Earth Umbra Shadow Cone (Eclipse Region)</span>
            </span>
            <input
              type="checkbox"
              checked={showEarthUmbraShadow}
              onChange={onToggleEarthUmbraShadow}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-cyan-300">
              <Disc className="w-3.5 h-3.5 text-cyan-400" />
              <span>Geostationary (GEO) & LEO Belts</span>
            </span>
            <input
              type="checkbox"
              checked={showGeoLeoBelts}
              onChange={onToggleGeoLeoBelts}
              className="w-4 h-4 rounded text-cyan-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-emerald-300">
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
              <span>Ecliptic-Lunar Line of Nodes</span>
            </span>
            <input
              type="checkbox"
              checked={showLineOfNodes}
              onChange={onToggleLineOfNodes}
              className="w-4 h-4 rounded text-emerald-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* Heliocentric Orbits */}
      {referenceFrame === 'heliocentric' && (
        <div className="space-y-2 pt-2 border-t border-gray-800/80 text-xs">
          <label className="text-[11px] font-mono uppercase text-gray-400">Heliocentric Orbits</label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-cyan-300">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block shadow-sm shadow-cyan-400/50" />
              <span>Earth Orbit around Sun</span>
            </span>
            <input
              type="checkbox"
              checked={showEarthOrbit}
              onChange={onToggleEarthOrbit}
              className="w-4 h-4 rounded text-cyan-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
            <span className="flex items-center space-x-2 text-pink-300">
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block shadow-sm shadow-pink-500/50" />
              <span>1-Year Lunar Epicycloid Ribbon</span>
            </span>
            <input
              type="checkbox"
              checked={showComposedMoonSunOrbit}
              onChange={onToggleComposedMoonSunOrbit}
              className="w-4 h-4 rounded text-pink-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* Solar System Planetary Bodies */}
      <div className="space-y-2 pt-2 border-t border-gray-800/80 text-xs">
        <label className="text-[11px] font-mono uppercase text-amber-400 font-bold flex items-center space-x-1.5">
          <Globe2 className="w-3.5 h-3.5 text-amber-400" />
          <span>Solar System Bodies</span>
        </label>

        <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
          <span className="flex items-center space-x-2 text-amber-200">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block shadow-sm shadow-amber-400/50" />
            <span>Planet, Moon, and Comet Orbit Paths</span>
          </span>
          <input
            type="checkbox"
            checked={showPlanetaryOrbits}
            onChange={onTogglePlanetaryOrbits}
            className="w-4 h-4 rounded text-amber-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
          <span className="flex items-center space-x-2 text-cyan-200">
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            <span>Name badges</span>
          </span>
          <input
            type="checkbox"
            checked={showPlanetLabels}
            onChange={onTogglePlanetLabels}
            className="w-4 h-4 rounded text-cyan-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
          <span className="flex items-center gap-2 text-amber-200">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            Main asteroid belt
          </span>
          <input
            type="checkbox"
            checked={showAsteroidBelt}
            onChange={onToggleAsteroidBelt}
            className="h-4 w-4 cursor-pointer accent-amber-400"
          />
        </label>

        <label className="flex items-center justify-between gap-2 cursor-pointer rounded-lg border border-gray-800/60 bg-gray-900/40 p-1.5 hover:bg-gray-900">
          <span>
            <span className="text-sky-300">Kuiper Belt</span>
            <span className="block text-[10px] text-gray-400">Modeled icy bodies beyond Neptune</span>
          </span>
          <input type="checkbox" checked={showKuiperBelt} onChange={onToggleKuiperBelt} className="h-4 w-4 cursor-pointer accent-sky-400" />
        </label>

        <label className="flex items-center justify-between gap-2 cursor-pointer rounded-lg border border-gray-800/60 bg-gray-900/40 p-1.5 hover:bg-gray-900">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border border-gray-400" />
            Sun–Earth Lagrange (L1–L5)
          </span>
          <input type="checkbox" checked={showSunEarthLagrange} onChange={onToggleSunEarthLagrange} className="h-4 w-4 cursor-pointer accent-blue-500" />
        </label>

        <label className="flex items-center justify-between gap-2 cursor-pointer rounded-lg border border-gray-800/60 bg-gray-900/40 p-1.5 hover:bg-gray-900">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 border border-gray-400" />
            Earth–Moon Lagrange (L1–L5)
          </span>
          <input type="checkbox" checked={showEarthMoonLagrange} onChange={onToggleEarthMoonLagrange} className="h-4 w-4 cursor-pointer accent-blue-500" />
        </label>

        <button
          type="button"
          onClick={onOpenHalleyLab}
          className="w-full rounded-lg border border-sky-800 bg-sky-950/50 px-2 py-1.5 text-left font-semibold text-sky-200 hover:bg-sky-900/50"
        >
          Halley’s Big Trip
        </button>

        <button
          type="button"
          onClick={onViewHalley}
          className="w-full rounded-lg border border-cyan-800/60 bg-cyan-950/30 px-2 py-1.5 text-left text-cyan-200 hover:bg-cyan-900/50"
        >
          View Halley near Saturn’s orbit
        </button>

        {/* Planet Telemetry Inspector */}
        {ephemeris.planets && ephemeris.planets.length > 0 && (
          <div className="p-2.5 rounded-xl bg-gray-900/80 border border-gray-800 space-y-2 font-mono">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-gray-400 uppercase tracking-wider">Inspect Body</span>
              <select
                aria-label="Inspect solar system body"
                value={selectedPlanetKey}
                onChange={(e) => setSelectedPlanetKey(e.target.value as PlanetKey)}
                className="bg-gray-800 text-gray-200 text-xs px-2 py-0.5 rounded border border-gray-700 focus:outline-none cursor-pointer"
              >
                {ephemeris.planets.map((p) => (
                  <option key={p.key} value={p.key} className="bg-gray-900">
                    {p.name}
                  </option>
                ))}
                {ephemeris.dwarfPlanets.map(body => (
                  <option key={body.key} value={body.key} className="bg-gray-900">{body.name} (dwarf planet)</option>
                ))}
              </select>
            </div>

            {selectedPlanet && (
              <div className="space-y-1 text-[10px] text-gray-300">
                <div className="flex justify-between">
                  <span className="text-gray-400">Semi-Major Axis:</span>
                  <span className="font-semibold text-amber-300">
                    {(selectedPlanet.semiMajorAxis / 1.495978707e11).toFixed(3)} AU (
                    {(selectedPlanet.semiMajorAxis / 1e9).toFixed(1)}M km)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Orbital Period:</span>
                  <span className="text-gray-200">
                    {selectedPlanet.orbitalPeriod > 86400 * 365
                      ? `${(selectedPlanet.orbitalPeriod / (86400 * 365.25)).toFixed(2)} yrs`
                      : `${Math.round(selectedPlanet.orbitalPeriod / 86400)} days`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Distance to Earth:</span>
                  <span className="text-cyan-300 font-semibold">
                    {(selectedPlanet.distanceFromEarthMeters / 1e9).toFixed(2)}M km (
                    {(selectedPlanet.distanceFromEarthMeters / 1.495978707e11).toFixed(3)} AU)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Ecliptic Inclination:</span>
                  <span className="text-purple-300">{selectedPlanet.inclinationDeg.toFixed(2)}°</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2 pt-2 border-t border-gray-800/80 text-xs">
        <label className="text-[11px] font-mono uppercase text-gray-400">Cislunar Visual Overlays</label>

        <label className="flex items-center justify-between cursor-pointer group p-1.5 rounded-lg bg-gray-900/40 hover:bg-gray-900 border border-gray-800/60">
          <span className="flex items-center space-x-2 text-purple-300">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-400 inline-block shadow-sm shadow-purple-400/50" />
            <span>Moon Orbit around Earth</span>
          </span>
          <input
            type="checkbox"
            checked={showMoonOrbit}
            onChange={onToggleMoonOrbit}
            className="w-4 h-4 rounded text-purple-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer group">
          <span className="text-gray-300 group-hover:text-white">Lunar Sphere of Influence (SOI)</span>
          <input
            type="checkbox"
            checked={showLunarSOI}
            onChange={onToggleLunarSOI}
            className="w-4 h-4 rounded text-blue-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer group">
          <span className="text-gray-300 group-hover:text-white">Atmospheric Rayleigh Glow</span>
          <input
            type="checkbox"
            checked={showAtmosphereGlow}
            onChange={onToggleAtmosphere}
            className="w-4 h-4 rounded text-blue-600 focus:ring-0 focus:outline-none bg-gray-800 border-gray-700 cursor-pointer"
          />
        </label>
      </div>

      <div className="pt-2 border-t border-gray-800/80 space-y-1.5 text-[11px] font-mono text-gray-400">
        <div className="flex justify-between">
          <span>Earth-Sun Distance:</span>
          <span className="text-gray-200">1.00 AU (149.6M km)</span>
        </div>
        <div className="flex justify-between">
          <span>Earth-Moon Distance:</span>
          <span className="text-gray-200">384,400 km</span>
        </div>
        <div className="flex justify-between">
          <span>Moon Orbital Inclination:</span>
          <span className="text-purple-300">5.145° (to Ecliptic)</span>
        </div>
        <div className="flex justify-between">
          <span>Moon Phase Angle:</span>
          <span className="text-cyan-300">{Math.round(ephemeris.moonPhaseAngle)}°</span>
        </div>
        {ephemeris.eclipseStatus !== 'none' && (
          <div className="p-1.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-center font-bold animate-pulse">
            ⚠️ {ephemeris.eclipseStatus === 'solar_eclipse' ? 'Solar Eclipse Alignment' : 'Lunar Eclipse Alignment'}
          </div>
        )}
      </div>
    </div>
  );
};
