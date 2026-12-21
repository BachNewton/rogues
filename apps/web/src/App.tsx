import { useGame } from "./game/store.ts";
import { useGamepad } from "./input/useGamepad.ts";
import { useKeyboard } from "./input/useKeyboard.ts";
import { DEFAULT_SKIN, skinExists } from "./skins/index.ts";
import { useUi } from "./ui/store.ts";
import { DebugPanel } from "./view/DebugPanel.tsx";
import { GameOver } from "./view/GameOver.tsx";
import { Hud } from "./view/Hud.tsx";
import { MapView } from "./view/MapView.tsx";
import { ContextMenu } from "./view/Menus.tsx";
import { OnlineBanner } from "./view/OnlineBanner.tsx";
import { LogPanel } from "./view/Recent.tsx";
import { ReportBanner } from "./view/ReportBanner.tsx";
import { ResolutionPanel } from "./view/ResolutionPanel.tsx";
import { SystemMenu } from "./view/SystemMenu.tsx";
import { Title } from "./view/Title.tsx";

export function App() {
  const skin = useUi((s) => s.skin);
  // No game yet: the page's address names no room.
  const title = useGame((s) => s.source === "none");
  useKeyboard();
  useGamepad();
  return (
    <div className="r-app" data-skin={skinExists(skin) ? skin : DEFAULT_SKIN}>
      {title ? (
        <Title />
      ) : (
        <>
          <MapView />
          <Hud />
          <ResolutionPanel />
          <ContextMenu />
          <GameOver />
          <LogPanel />
          <DebugPanel />
          <OnlineBanner />
          <SystemMenu />
        </>
      )}
      <ReportBanner />
    </div>
  );
}
