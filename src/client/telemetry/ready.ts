import { telemetry } from '@devvit/analytics/client/reddit';
import { telemetryConfig } from '../../shared/config/telemetryConfig';

let sent = false;
export function reportReady(): void {
  if (!telemetryConfig.journeysEnabled || sent) return;
  sent = true;
  // Analytics failure must never block entry; approval is tracked in the status document.
  void telemetry.appReady().catch(() => undefined);
}
