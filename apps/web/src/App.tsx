import { useGame } from "./game/store.ts";
import { useGamepad } from "./input/useGamepad.ts";
import { useKeyboard } from "./input/useKeyboard.ts";
import { useSettings } from "./ui/settings.ts";
import { DebugPanel } from "./view/DebugPanel.tsx";
import { GameOver } from "./view/GameOver.tsx";
import { Hud } from "./view/Hud.tsx";
import { MapView } from "./view/MapView.tsx";
import { ContextMenu } from "./view/Menus.tsx";
import { OnlineBanner } from "./view/OnlineBanner.tsx";
import { ReportBanner } from "./view/ReportBanner.tsx";
import { SystemMenu } from "./view/SystemMenu.tsx";
import { Title } from "./view/Title.tsx";

export function App() {
  // No game yet: the page's address names no room.
  const title = useGame((s) => s.source === "none");
  const speed = useSettings((s) => s.animationSpeed);
  useKeyboard();
  useGamepad();
  return (
    <div className="r-app" style={{ "--r-speed": speed } as React.CSSProperties}>
      {title ? (
        <Title />
      ) : (
        <>
          <MapView />
          <Hud />
          <ContextMenu />
          <GameOver />
          <DebugPanel />
          <OnlineBanner />
          <SystemMenu />
        </>
      )}
      <ReportBanner />
    </div>
  );
}
