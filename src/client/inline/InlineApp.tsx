import { CommunitySignal } from '../community/Community';
import { useEffect, useState } from 'react';
import { requestExpandedMode } from '@devvit/web/client';
import { copy } from '../../shared/copy';
import { SignalMark } from '../components/SignalMark';
import { reportReady } from '../telemetry/ready';

export function InlineApp() {
  const [day, setDay] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(reportReady, []);
  return (
    <main className="screen inline">
      <header>
        <h1>
          {copy.titleMain}
          <span>{copy.titleSub}</span>
        </h1>
        <p className="muted">
          {day ? copy.datedTitle(copy.dailyTitle, day) : copy.dailyTitle}
        </p>
      </header>
      <SignalMark />
      <div className="entry">
        <p>{copy.enterHelp}</p>
        <button
          className="primary"
          onClick={(event) => {
            try {
              setFailed(false);
              requestExpandedMode(event.nativeEvent, 'game');
            } catch {
              setFailed(true);
            }
          }}
        >
          {copy.play}
        </button>
        {failed && <p role="alert">{copy.expandError}</p>}
      </div>
      <footer>
        <CommunitySignal onDay={setDay} />
      </footer>
    </main>
  );
}
