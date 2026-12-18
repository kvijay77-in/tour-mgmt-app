import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const SOUNDS = {
  success: require('../../../assets/sounds/success.wav'),
  error: require('../../../assets/sounds/error.wav'),
} as const;

type SoundKind = keyof typeof SOUNDS;

const players: Partial<Record<SoundKind, AudioPlayer>> = {};
let audioModeSet = false;

async function playSound(kind: SoundKind) {
  try {
    if (!audioModeSet) {
      audioModeSet = true;
      // Respect the device silent/vibrate mode and never interrupt the user's own audio.
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    }
    let player = players[kind];
    if (!player) {
      player = createAudioPlayer(SOUNDS[kind]);
      players[kind] = player;
    }
    await player.seekTo(0);
    player.play();
  } catch {
    // Best-effort: haptics still give feedback if audio fails.
  }
}

export async function playSuccess() {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {}
  void playSound('success');
}

export async function playFailure(kind: 'error' | 'warning' = 'error') {
  try {
    await Haptics.notificationAsync(kind === 'error' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning);
  } catch {}
  void playSound('error');
}

export async function playScanTick() {
  try {
    await Haptics.selectionAsync();
  } catch {}
}

export default {
  playSuccess,
  playFailure,
  playScanTick,
};
