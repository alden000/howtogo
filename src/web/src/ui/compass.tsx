/**
 * 2.0 heading disc (STYLE-GUIDE v2.0 §1.4 `compass`, §3.3 walk steps, Director OQ4: shown only when the compass is
 * reliable, hidden otherwise). Takes the heading already corrected for the device (the same reliability flag the
 * map heading uses); `bearing` is the direction to walk. The arrow points bearing − heading.
 * Renders nothing when unreliable or when either angle is unknown.
 */
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';

export interface CompassArrowProps {
  lang: UiLang;
  /** Device heading, degrees clockwise from north. */
  heading: number | null | undefined;
  /** Bearing to walk, degrees clockwise from north. */
  bearing: number | null | undefined;
  reliable: boolean;
}

/** Arrow rotation in degrees (0–359), or null when the disc must be hidden. */
export function arrowAngle(p: Pick<CompassArrowProps, 'heading' | 'bearing' | 'reliable'>): number | null {
  if (!p.reliable || p.heading == null || p.bearing == null || !Number.isFinite(p.heading) || !Number.isFinite(p.bearing)) return null;
  return Math.round((((p.bearing - p.heading) % 360) + 360) % 360);
}

export function CompassArrow(p: CompassArrowProps) {
  const a = arrowAngle(p);
  if (a == null) return null;
  return (
    <span class="compass" role="img" aria-label={v2t(p.lang, 'compass')} data-testid="compass" data-angle={a}>
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${a}deg)` }}>
        <path d="M12 3.5l5.5 15-5.5-3.4-5.5 3.4z" />
      </svg>
    </span>
  );
}
