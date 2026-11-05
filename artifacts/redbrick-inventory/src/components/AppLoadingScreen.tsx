import { maloLogo } from '../lib/brand';
import './AppLoadingScreen.css';

export interface AppLoadingScreenProps {
  message?: string;
  compact?: boolean;
}

export function AppLoadingScreen({
  message = 'Preparing your workspace',
  compact = false,
}: AppLoadingScreenProps) {
  return (
    <div
      className={`malo-loading${compact ? ' malo-loading--compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="malo-loading__content">
        <img className="malo-loading__logo" src={maloLogo} alt="MALO Food Industries" />
        <div className="malo-loading__activity" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="malo-loading__message">{message}</p>
        {!compact && <p className="malo-loading__caption">Inventory · billing · accounts</p>}
      </div>
    </div>
  );
}
