/**
 * Sound, on the Settings screen: how loud the game is, and Mute, which keeps
 * the volume for when it is turned on again. Left and right change the volume
 * while it's highlighted, and confirm mutes.
 */
import { keyHint } from "../input/keys.ts";
import { sampleSound } from "../ui/sound.ts";
import { useUi } from "../ui/store.ts";
import { useVolume, VOLUME, type Volume, volumeLabel } from "../ui/volume.ts";
import { Button } from "./kit.tsx";

export function SoundSettingView({
  volume,
  muted,
  focused,
  hint,
  onVolume,
  onMute,
}: Volume & {
  focused: boolean;
  /** The key or button that mutes while it's highlighted. */
  hint: string | null;
  onVolume?: (volume: number) => void;
  onMute?: () => void;
}) {
  const label = volumeLabel({ volume, muted });
  return (
    <div className="r-setting" data-focused={focused}>
      <label className="r-setting-name" htmlFor="setting-volume">
        Sound
      </label>
      <span className="r-setting-value">
        {label}
        <Button hint={focused ? hint : null} onPress={onMute}>
          {muted ? "Unmute" : "Mute"}
        </Button>
      </span>
      <input
        id="setting-volume"
        className="r-slider"
        type="range"
        min={VOLUME.min}
        max={VOLUME.max}
        step={VOLUME.step}
        value={volume}
        aria-valuetext={label}
        onChange={(e) => onVolume?.(Number(e.target.value))}
      />
      <span className="r-setting-ends" aria-hidden="true">
        <span>Quieter</span>
        <span>Louder</span>
      </span>
      <span className="r-muted r-setting-note">
        How loud the game is for you. Nobody else's changes.
      </span>
    </div>
  );
}

export function SoundSetting({ focused }: { focused: boolean }) {
  const { volume, muted, setVolume, toggleMuted } = useVolume();
  const device = useUi((s) => s.device);
  return (
    <SoundSettingView
      volume={volume}
      muted={muted}
      focused={focused}
      hint={keyHint("confirm", device)}
      onVolume={(to) => {
        setVolume(to);
        sampleSound();
      }}
      onMute={toggleMuted}
    />
  );
}
