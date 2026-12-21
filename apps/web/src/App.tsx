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

export function App() {
  const skin = useUi((s) => s.skin);
  useKeyboard();
  useGamepad();
  return (
    <div className="r-app" data-skin={skinExists(skin) ? skin : DEFAULT_SKIN}>
      <MapView />
      <Hud />
      <ResolutionPanel />
      <ContextMenu />
      <GameOver />
      <LogPanel />
      <DebugPanel />
      <ReportBanner />
      <OnlineBanner />
      <SystemMenu />
    </div>
  );
}
