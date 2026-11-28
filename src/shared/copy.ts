import type { RunMode, VerifiedResult } from './runs/types';
const counted = (n: number, singular: string, plural: string) =>
  `${n} ${n === 1 ? singular : plural}`;
const elapsed = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
};

const gameTitle = 'Pitch Dark: Echoes';
const searchTitle = 'The Search';
const difficultyLabels = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
} as const;

const victories = [
  'Against all odds, you found someone.',
  'Turns out love isn’t completely blind.',
  'Finally, a successful connection.',
  'You found your person. Fictionally, at least.',
  'Relationship status: maze complete.',
];
const timeouts = [
  'Five minutes. Still single.',
  'Apparently, love wasn’t just around the corner.',
  'Relationship status: lost in the maze.',
  'Even your fictional soulmate got tired of waiting.',
  'They were so close. Allegedly.',
];
function runLine(id: string, lines: string[]) {
  let index = 0;
  for (const letter of id)
    index = (index * 31 + letter.charCodeAt(0)) % lines.length;
  return lines[index]!;
}

export const copy = {
  gameTitle,
  searchTitle,
  difficultyLabels,
  difficultyDescriptions: {
    easy: 'Love at first echo.',
    medium: "It's complicated.",
    hard: 'Emotionally unavailable.',
  },
  objective: 'Find your fictional soulmate.',
  timedObjective: 'Find your fictional soulmate in five minutes.',
  searchIntro: 'You can’t see them. Send an echo to find your way.',
  duration: elapsed,
  timeLeft: 'Time remaining',
  timeUp: 'Time’s up',
  clockFailed: 'Time ran out. Reconnect to confirm the result.',
  victoryLine: (id: string) => runLine(id, victories),
  timeoutLine: (id: string) => runLine(id, timeouts),
  timeoutSummary: (time: number, echoes: number, moves: number) =>
    `Time survived ${elapsed(time)} · Saved ${counted(echoes, 'echo', 'echoes')} · ${counted(moves, 'move attempt', 'move attempts')}`,

  signIn: 'Sign in to Reddit to start or resume a run.',
  reloadRun: 'Reload saved run',
  rankedRules:
    'One ranked attempt today. Use at least one echo. Ending or letting it expire counts as an unfinished attempt.',
  startRanked: 'Start ranked attempt',
  startPractice: 'Start practice',
  endHeading: 'End this ranked attempt?',
  endDetail:
    'This uses your ranked attempt for today. You can replay this maze in practice.',
  keepPlaying: 'Keep playing',
  ending: 'Ending attempt…',
  endFailed: 'Could not confirm the end of this attempt. Try again.',
  endAttempt: 'End attempt',
  exitReached: 'Partner found.',
  verifying: 'Checking your run…',
  runEnded: 'Attempt ended',
  expiredRun: 'Time ran out. This attempt has ended without a result.',
  rejectedRun:
    'This attempt ended without a verified result. You can play again in practice.',
  runRequestFailed: 'The run could not be loaded or saved. Please retry.',
  runConflict:
    'Another checkpoint differs from this session. Reload to recover it.',
  runLimit: 'Run limit reached. End this attempt to play again in practice.',
  syncFailed: 'Progress could not sync. Keep this page open and retry saving.',
  submitFailed: 'Verification could not finish. Retry with this same run.',
  retrySave: 'Retry saving',
  retrySubmit: 'Retry verification',
  rankedLabel: 'Ranked attempt',
  practiceLabel: 'Practice · unranked',
  copyResult: 'Copy result',
  copied: 'Result copied.',
  manualCopy: 'Select and copy your result:',
  close: 'Close',
  compareRuns: 'Compare runs',
  firstFinisher: 'First verified finish for this challenge.',
  shareResult: (result: VerifiedResult, mode: RunMode) => {
    const date = result.challengeId.split(':')[0];
    const label = mode === 'ranked' ? 'Ranked' : 'Unranked practice';
    const difficulty = result.difficulty
      ? ` · ${difficultyLabels[result.difficulty]}`
      : '';
    return `${gameTitle} — ${searchTitle}
${date} UTC · ${label}${difficulty}
I found my fictional soulmate in ${elapsed(result.completionTimeMs)} using ${counted(result.sonarPulses, 'echo', 'echoes')}.
Echo cost: ${result.effectiveEchoCost} · Collisions: ${result.collisions}`;
  },
  resultSummary: (cost: number, collisions: number, time: number) =>
    `Echo cost ${cost} · ${counted(collisions, 'collision', 'collisions')} · ${elapsed(time)}`,
  searchDate: (date?: string) =>
    date ? `${searchTitle} · ${date} UTC` : searchTitle,
  communityEcho: 'Community Echo',
  chamberProgress: 'Forgotten Chamber unlock progress',
  echoProgress: (total: number, target: number, days: number) =>
    total >= target
      ? `${counted(total, 'verified finish', 'verified finishes')} · ${counted(days, 'day', 'days')} played`
      : `Forgotten Chamber · ${total} of ${target} verified finishes · ${counted(days, 'day', 'days')} played`,
  daySignal: (date: string, count: number, walls: number) =>
    `${date} UTC · ${counted(count, 'verified run', 'verified runs')} · ${counted(walls, 'wall', 'walls')} remembered`,
  silentDay: (date: string) =>
    `${date} UTC · The passage is quiet. Be the first to finish.`,
  chamberOpen: 'The Forgotten Chamber is open.',
  enterChamber: 'Enter Forgotten Chamber',
  chamberLabel: 'Forgotten Chamber · unranked',
  chamberWon: 'Chamber exit found.',
  returnDaily: 'Back to daily',
  refresh: 'Refresh signal',
  retryCommunity: 'Retry community signal',
  listening: 'Listening for community echoes…',
  mapTitle: 'Community Map',
  today: 'Today',
  latest: 'Latest full day',
  mapDay: (date: string, fallback: boolean) =>
    `${date} UTC${fallback ? ' · Latest full day' : ''}`,
  mapLegend:
    'Shaded cells show foot traffic. Thick cyan lines are your imprints. Thin green lines are community imprints.',
  mapCounts: (walls: number, cells: number) =>
    `Community map with ${walls} imprinted walls and ${cells} walked cells.`,
  leaderboard: 'Top five',
  echoDistribution: 'Echo cost distribution',
  costCount: (cost: string, count: number) =>
    `Cost ${cost} · ${counted(count, 'run', 'runs')}`,
  rankRow: (id: string, cost: number, pulses: number, ms: number) =>
    `${id} · cost ${cost} · ${pulses} pulses · ${(ms / 1000).toFixed(1)} s`,
  yourRank: (rank: number, percent: number) =>
    `Your rank: ${rank}. Your cost matched or beat ${percent}% of runs.`,
  streak: (days: number) => `Current streak: ${counted(days, 'day', 'days')}`,
  dailyTitle: 'Daily echoes',
  dailyPreview: 'Daily maze · unranked preview',
  dailyUnavailable: 'Today’s maze is unavailable. Please try again later.',
  titleMain: 'Pitch Dark',
  clockHint: 'First move or echo starts the clock.',
  prototype: 'Echo Imprint prototype',
  prototypeNote: 'Fixed maze. No ranked attempt or saved result.',
  play: 'Enter the maze',
  enterHelp: 'Send an echo to reveal the walls. Find your partner at the exit.',
  community: 'No community echoes yet.',
  communityNote: 'This prototype does not collect discoveries.',
  loading: 'Finding the entrance…',
  loadError:
    'The entrance could not be loaded. Check your connection and try again.',
  offline: 'Connection lost. Reconnect to load the entrance.',
  retry: 'Try again',
  expandError: 'The maze could not open. Try entering again.',
  ready: 'Send an echo to see the walls.',
  collision: 'Wall. Try another direction.',
  moved: 'Passage clear.',
  won: 'You’re out.',
  wonNote: 'Exit found. This prototype result is not saved.',
  restart: 'Explore again',
  reset: 'Restart maze',
  echoes: 'Echoes',
  sendEcho: 'Send echo',
  echoHint: 'Echo again to remember nearby walls.',
  thirdEchoHint: 'Hit a wall 3 times. Be close on the last echo.',
  mirrorHelp: 'Silver panels turn the echo.',
  echoHelp: 'Space to echo. Arrows to move.',
  echoSent: 'Signal sent.',
  slowed: 'Echo expanding. Moving at 55%.',
  mute: 'Mute sound',
  reduceMotion: 'Reduce motion',
  touchControls: 'Tap to step. Hold to walk.',
  board:
    'Dark maze. You are the cyan walker. Your amber partner has one hand raised. Send an echo with Space or the button to reveal walls. Move with arrow keys, WASD, or direction buttons.',
  position: (x: number, y: number) => `Column ${x + 1}, row ${y + 1}.`,
  directions: {
    N: 'Move north',
    E: 'Move east',
    S: 'Move south',
    W: 'Move west',
  },
  player: 'You',
  findPartner: 'Find your partner',
  settings: 'Settings',
  destination: (x: number, y: number) =>
    `Partner at column ${x + 1}, row ${y + 1}.`,
  partner: 'Fictional partner',
  characters: 'Characters',
  appearances: {
    neutral: 'Neutral',
    masculine: 'Masculine',
    feminine: 'Feminine',
  },
  postCreatedTitle: 'Pitch Dark: Echoes — Daily sonar maze',
  postError: 'Post could not be created. Try again from the moderator menu.',
  moderatorOnly: 'Only a subreddit moderator can create this post.',
} as const;
