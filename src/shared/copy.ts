import type { FamilyMemberId } from './reunion/family';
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
  searchSubtitle: 'Love is blind. Apparently, so are you.',
  timedObjective: 'Find your fictional soulmate in five minutes.',
  searchIntro: 'You can’t see them. Send an echo to find your way.',
  dailyChallengeLabel: (date?: string) =>
    date ? `Daily challenge · ${date} UTC` : 'Daily challenge',
  dailyWaiting: 'Today’s maze is waiting for you.',
  statVerifiedReunions: 'Verified reunions',
  statAvgClearTime: 'Avg clear time',
  statEchoCost: 'Echo cost',
  statCollisions: 'Collisions',
  statTime: 'Time',
  statEchoes: 'Echoes',
  statMoves: 'Moves',
  statTimeLimitValue: '05:00',
  statTimeLimitLabel: 'Challenge limit',
  statImprintValue: '3 echoes',
  statImprintLabel: 'To imprint walls',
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
  startRanked: 'Find them',
  startPractice: 'Start practice',
  endHeading: 'End this ranked attempt?',
  endDetail:
    'This uses your ranked attempt for today. You can replay this maze in practice.',
  keepPlaying: 'Keep playing',
  ending: 'Ending attempt…',
  endFailed: 'Could not confirm the end of this attempt. Try again.',
  endAttempt: 'End attempt',
  exitReached: 'Partner found!',
  verifying: 'Recording your run…',
  verificationVerified: 'Run verified and recorded.',
  verificationPending: 'Run saved on this device — not confirmed yet.',
  verificationPendingNetwork:
    'No connection — run saved on this device. Retry when online.',
  verificationPendingTimeout:
    'Verification timed out — run saved on this device. Retry safely.',
  verificationPendingServer:
    'Server unavailable — run saved on this device. Retry safely.',
  verificationPendingAuth:
    'Sign in to Reddit to finish recording your saved run.',
  verificationRejected: 'Run could not be verified as ranked.',
  partnerReachedNote: 'Confirming your route with the server.',
  runEnded: 'Attempt ended',
  expiredRun: 'Time ran out. This attempt has ended without a result.',
  rejectedRun:
    'This attempt ended without a verified result. You can play again in practice.',
  runRequestFailed: 'The run could not be loaded or saved. Please retry.',
  runConflict:
    'Another checkpoint differs from this session. Reload to recover it.',
  runLimit: 'Run limit reached. End this attempt to play again in practice.',
  syncFailed: 'Progress could not sync. Keep this page open and retry saving.',
  submitFailed: 'Run saved on this device — not confirmed yet.',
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
  reunionTitle: 'The Reunion',
  reunionTagline: 'Finding love was just the beginning.',
  reunionUnlockIntro: 'You found love. Now meet the family.',
  reunionUnlockDetail:
    'Five family members. One dark maze. Hundreds of questionable navigators.',
  reunionObjective: 'Bring everyone home.',
  reunionProgressLabel: 'The Reunion unlock progress',
  reunionPointsProgress: (points: number, target: number) =>
    `Community progress: ${points} / ${target}`,
  reunionPointsRemaining: (remaining: number) =>
    `${counted(remaining, 'point', 'points')} left to unlock the 5-member family maze.`,
  reunionUnlockHint: 'Complete daily challenges to help unlock the family maze.',
  reunionContribInvite: 'Finish today’s ranked run to contribute +1 pt.',
  reunionLockedBadge: 'Locked',
  reunionUnlockedBadge: 'Open now',
  yourContribution: (points: number) =>
    `Your contribution: ${counted(points, 'point', 'points')}`,
  echoProgress: (total: number, target: number, days: number) =>
    `${counted(total, 'verified finish', 'verified finishes')} · ${counted(days, 'day', 'days')} played · ${target} pts per unlock`,
  daySignal: (date: string, count: number, walls: number) =>
    `${date} UTC · ${counted(count, 'verified run', 'verified runs')} · ${counted(walls, 'wall', 'walls')} remembered`,
  silentDay: (date: string) =>
    `${date} UTC · The passage is quiet. Be the first to finish.`,
  reunionOpen: 'The Reunion is open.',
  enterReunion: 'Enter The Reunion',
  viewReunionSummary: 'View Reunion summary',
  enterNextReunion: 'Enter next Reunion',
  reunionLabel: 'The Reunion · community',
  reunionTimedSubtitle: 'Community exploration · 5 min',
  startExploration: 'Start exploration',
  resumeExploration: 'Resume exploration',
  endExploration: 'End exploration',
  exploreAgain: 'Explore again',
  reunionEnded: 'Exploration ended.',
  reunionTimeoutLine: 'Even a family reunion couldn’t bring you together.',
  reunionCompleteHeading: 'The Reunion — Complete',
  reunionCompleteLine1: 'For once, the whole family showed up.',
  reunionCompleteLine2: 'Everyone made it home. Somehow.',
  familyFound: (found: number, total: number) =>
    `Family found: ${found}/${total}`,
  communityExplorers: (count: number) => `Community explorers: ${count}`,
  mazeDiscovered: (percent: number) => `Maze discovered: ${percent}%`,
  foundBy: (userId: string) => `Found by ${userId}`,
  missingInMaze: 'Missing in the maze',
  familyMemberNames: {
    mother: 'Mother',
    father: 'Father',
    sibling: 'Sibling',
    grandparent: 'Grandparent',
    pet: 'Pet',
  } satisfies Record<FamilyMemberId, string>,
  familyMemberQuotes: {
    mother: 'Found you. Now explain your career choices.',
    father: 'Finally. He said he knew a shortcut.',
    sibling: "Unfortunately, you're still related.",
    grandparent: 'At least someone remembered to visit.',
    pet: 'Finally, someone worth looking for.',
  } satisfies Record<FamilyMemberId, string>,
  familyDiscoveredLine: (member: FamilyMemberId, names: Record<FamilyMemberId, string>, quotes: Record<FamilyMemberId, string>) =>
    `${names[member]} found — "${quotes[member]}"`,
  reunionBoard:
    'Dark community maze. You are the cyan walker. Discovered family members appear in green. Send an echo with Space or the button to reveal walls. Move with arrow keys, WASD, or direction buttons.',
  reunionExploreHelp:
    'Send an echo to reveal the walls. Search the branches to reunite the missing family.',
  reunionMapSummary: (walls: number, cells: number) =>
    `Reunion map with ${walls} imprinted walls and ${cells} walked cells.`,
  shareReunionStatus: (found: number, total: number, completed: boolean) =>
    completed
      ? `Pitch Dark: Echoes — The Reunion\nOur subreddit reunited all ${found} out of ${total} family members.\nEveryone made it home. Somehow.`
      : `Pitch Dark: Echoes — The Reunion\nOur subreddit has reunited ${found} out of ${total} family members.`,
  copyStatus: 'Copy status',
  chamberProgress: 'The Reunion unlock progress',
  chamberOpen: 'The Reunion is open.',
  enterChamber: 'Enter The Reunion',
  chamberLabel: 'The Reunion · community',
  chamberWon: 'Reunion complete.',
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
  unmute: 'Unmute sound',
  reduceMotion: 'Reduce motion',
  touchControls: 'Tap the center ring to send an echo. Drag in any direction to walk.',
  controlHintTap: 'TAP TO ECHO',
  controlHintDrag: 'DRAG TO MOVE',
  controlAriaLabel: 'Sonar and movement control. Tap to send an echo, or drag to walk.',
  communityEchoCaption: 'Shared subreddit signal',
  communityEchoLockedHint: 'Opens once the community reaches 100 pts.',
  communityEchoReadyHint: 'The Reunion maze is open.',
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
