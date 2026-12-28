import { SPEED_STYLE } from "./game/speed.ts";
import { useGame } from "./game/store.ts";
import { useGamepad } from "./input/useGamepad.ts";
import { useKeyboard } from "./input/useKeyboard.ts";
import { useTaking } from "./input/useTaking.ts";
import { useOnline } from "./net/online.ts";
import { useUi } from "./ui/store.ts";
import {
  DebugPanel,
  Details,
  GameOver,
  OnlineBanner,
  OutdatedGame,
  ReportBanner,
  SystemMenu,
} from "./view/Connected.tsx";
import { Hud } from "./view/Hud.tsx";
import { LobbyScreen, SeatsScreen } from "./view/LobbyScreen.tsx";
import { MapView } from "./view/MapView.tsx";
import { MotionLayer } from "./view/Motion.tsx";
import { Title } from "./view/Title.tsx";

export function App() {
  // The page's address names no room.
  const title = useGame((s) => s.source === "none");
  const outdated = useOnline((s) => s.outdated !== null);
  // A campaign is in its lobby or playing a scenario; nothing is on screen until its room says which.
  const inRoom = useOnline((s) => s.room !== null);
  const at = useOnline((s) => s.at);
  // Players and seats covers the game, with a details card and a notice of its own.
  const seats = useUi((s) => s.system === "players");
  useKeyboard();
  useTaking();
  useGamepad();
  return (
    <div className="r-app" style={SPEED_STYLE}>
      {title ? (
        <Title />
      ) : outdated ? (
        <OutdatedGame />
      ) : inRoom && at === null ? (
        <OnlineBanner />
      ) : at === "lobby" ? (
        <LobbyScreen />
      ) : (
        <>
          <MapView />
          <Hud />
          {!seats && <Details />}
          <GameOver />
          <DebugPanel />
          {seats ? <SeatsScreen /> : <OnlineBanner />}
          <SystemMenu />
          <MotionLayer />
        </>
      )}
      <ReportBanner />
    </div>
  );
}
