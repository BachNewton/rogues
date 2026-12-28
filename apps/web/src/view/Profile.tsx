/**
 * The player's name in the top right corner, on the title screen and in the
 * lobby: a click opens their profile under it, which for now is the name they
 * go by. Pure views; `ProfileCorner` in `Connected.tsx` draws them from the stores.
 */

import { Glyph } from "./Glyph.tsx";
import { Button, Panel } from "./kit.tsx";

export interface ProfileData {
  name: string;
  open: boolean;
  /** It's in the way of what the player pressed: Continue goes on to it. */
  asking: boolean;
}

export function ProfileView({
  profile,
  onToggle,
  onName,
  onDone,
}: {
  profile: ProfileData;
  onToggle?: () => void;
  onName?: (name: string) => void;
  /** Enter in the field, or its button. */
  onDone?: () => void;
}) {
  const { name, open, asking } = profile;
  const named = name.trim() !== "";
  return (
    <div className="r-profile" data-named={named}>
      <Button className="r-profile-name" expanded={open} onPress={onToggle}>
        <Glyph name="player" />
        {named ? name : "Add your name"}
      </Button>
      {open && (
        <Panel
          className="r-profile-panel"
          label="Your profile"
          actions={
            <Button kind="primary" disabled={!named} onPress={onDone}>
              {asking ? "Continue" : "Done"}
            </Button>
          }
          note="Kept on this device"
          data={{ "data-native-keys": "" }}
        >
          <div className="r-profile-body">
            <label htmlFor="profile-name">Your name</label>
            <input
              id="profile-name"
              className="r-input"
              value={name}
              maxLength={24}
              autoComplete="nickname"
              // biome-ignore lint/a11y/noAutofocus: opened by the player, to type their name
              autoFocus
              onChange={(e) => onName?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && named) onDone?.();
              }}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}
