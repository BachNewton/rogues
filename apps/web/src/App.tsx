import { useGamepad } from "./input/useGamepad.ts";
import { useKeyboard } from "./input/useKeyboard.ts";
import { skinExists } from "./skins/index.ts";
import { useUi } from "./ui/store.ts";
import { DebugPanel } from "./view/DebugPanel.tsx";
import { Feed, LogPanel } from "./view/Feed.tsx";
import { GameOver } from "./view/GameOver.tsx";
import { Hud } from "./view/Hud.tsx";
import { MapView } from "./view/MapView.tsx";
import { ContextMenu } from "./view/Menus.tsx";
import { PromptLayer } from "./view/PromptLayer.tsx";

export function App() {
  const skin = useUi((s) => s.skin);
  useKeyboard();
  useGamepad();
  return (
    <div className="r-app" data-skin={skinExists(skin) ? skin : "null"}>
      <MapView />
      <Hud />
      <Feed />
      <ContextMenu />
      <PromptLayer />
      <GameOver />
      <LogPanel />
      <DebugPanel />
    </div>
  );
}
